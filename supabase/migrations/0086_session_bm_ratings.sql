-- T-137 (part 2/2): 세션 실력 점수 일괄·재계산·오늘 기록·급수 랭킹 (FR-I12)
-- 선행: 0085_rating_metric_bm_doubles.sql
-- Elo 공식은 packages/core/rating/elo.ts · public._elo_* 와 동일.

-- ══════════════════════════════════════════════════════════════
-- 1. metric · rating_events 소스 (session_game)
-- ══════════════════════════════════════════════════════════════

alter table public.rating_events
  alter column match_id drop not null;

alter table public.rating_events
  add column if not exists session_game_id uuid references public.session_games(id) on delete cascade;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'rating_events_source_chk'
  ) then
    alter table public.rating_events
      add constraint rating_events_source_chk check (
        (match_id is not null and session_game_id is null)
        or (match_id is null and session_game_id is not null)
      );
  end if;
end $$;

create unique index if not exists rating_events_session_game_user_metric_uidx
  on public.rating_events (session_game_id, user_id, metric)
  where session_game_id is not null;

create index if not exists rating_events_session_game_idx
  on public.rating_events (session_game_id)
  where session_game_id is not null;

-- ══════════════════════════════════════════════════════════════
-- 2. 점수 마진 가중치 (배드민턴 scores jsonb)
-- ══════════════════════════════════════════════════════════════

create or replace function public._elo_margin_weight_from_bm_scores(
  p_scores jsonb,
  p_points_per_game int,
  p_games_to_win int
)
returns numeric
language plpgsql
immutable
as $$
declare
  v_diff numeric := 0;
  v_denom numeric;
  e jsonb;
begin
  if p_scores is null or jsonb_typeof(p_scores) <> 'array' then
    return 1;
  end if;
  for e in select value from jsonb_array_elements(p_scores) loop
    v_diff := v_diff + coalesce((e->>'t1')::numeric, 0) - coalesce((e->>'t2')::numeric, 0);
  end loop;
  v_denom := greatest(coalesce(p_points_per_game, 1), 1)
           * greatest(coalesce(p_games_to_win, 1), 1);
  return 0.5 + 0.5 * least(1::numeric, abs(v_diff) / v_denom);
end;
$$;

-- ══════════════════════════════════════════════════════════════
-- 3. 한 게임 반영
-- ══════════════════════════════════════════════════════════════

create or replace function public.apply_session_game_rating(p_game_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_game public.session_games%rowtype;
  v_sess public.play_sessions%rowtype;
  v_t1_avg numeric;
  v_t2_avg numeric;
  v_margin numeric := 1;
  v_uid uuid;
  v_before numeric;
  v_games int;
  v_delta numeric;
  v_after numeric;
  v_e numeric;
  v_s numeric;
  v_k numeric;
  v_team_avg numeric;
  v_opp_avg numeric;
  v_points int;
  v_gtw int;
begin
  select * into v_game from public.session_games where id = p_game_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_game.status is distinct from 'finished' or v_game.winner is null then
    return;
  end if;

  select * into v_sess from public.play_sessions where id = v_game.session_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(v_sess.club_id::text || ':bm_doubles', 0)
  );

  if exists (
    select 1 from public.rating_events re
    where re.session_game_id = p_game_id and re.metric = 'bm_doubles'
  ) then
    return;
  end if;

  select avg(coalesce(pr.value, 1500)) into v_t1_avg
  from unnest(v_game.team1) as u(uid)
  left join public.player_ratings pr
    on pr.club_id = v_sess.club_id and pr.user_id = u.uid and pr.metric = 'bm_doubles';

  select avg(coalesce(pr.value, 1500)) into v_t2_avg
  from unnest(v_game.team2) as u(uid)
  left join public.player_ratings pr
    on pr.club_id = v_sess.club_id and pr.user_id = u.uid and pr.metric = 'bm_doubles';

  v_points := coalesce((v_game.format->>'points')::int, 21);
  v_gtw := coalesce((v_game.format->>'games_to_win')::int, 1);
  v_margin := public._elo_margin_weight_from_bm_scores(v_game.scores, v_points, v_gtw);

  foreach v_uid in array (v_game.team1 || v_game.team2) loop
    select coalesce(pr.value, 1500), coalesce(pr.games, 0)
      into v_before, v_games
    from (select 1) _
    left join public.player_ratings pr
      on pr.club_id = v_sess.club_id and pr.user_id = v_uid and pr.metric = 'bm_doubles';

    if v_uid = any (v_game.team1) then
      v_team_avg := v_t1_avg;
      v_opp_avg := v_t2_avg;
      v_s := case when v_game.winner = 1 then 1 else 0 end;
    else
      v_team_avg := v_t2_avg;
      v_opp_avg := v_t1_avg;
      v_s := case when v_game.winner = 2 then 1 else 0 end;
    end if;

    v_e := public._elo_expected(v_team_avg, v_opp_avg);
    v_k := public._elo_k(v_games);
    v_delta := round(v_k * (v_s - v_e) * v_margin, 1);
    v_after := v_before + v_delta;

    insert into public.rating_events (
      club_id, user_id, metric, match_id, session_game_id, before, delta, after
    ) values (
      v_sess.club_id, v_uid, 'bm_doubles', null, p_game_id, v_before, v_delta, v_after
    );

    insert into public.player_ratings as pr (
      club_id, user_id, metric, value, games, provisional, updated_at
    ) values (
      v_sess.club_id, v_uid, 'bm_doubles', v_after, v_games + 1,
      (v_games + 1) < 10, now()
    )
    on conflict (club_id, user_id, metric) do update
      set value = excluded.value,
          games = excluded.games,
          provisional = excluded.provisional,
          updated_at = now();
  end loop;
end;
$$;

create or replace function public.apply_session_ratings(p_session_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
begin
  for r in
    select g.id
    from public.session_games g
    where g.session_id = p_session_id
      and g.status = 'finished'
      and g.winner is not null
    order by g.finished_at asc nulls last, g.seq asc, g.id asc
  loop
    perform public.apply_session_game_rating(r.id);
  end loop;
end;
$$;

create or replace function public.rebuild_bm_doubles(p_club_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
begin
  perform pg_advisory_xact_lock(
    hashtextextended(p_club_id::text || ':bm_doubles', 0)
  );

  delete from public.rating_events
  where club_id = p_club_id and metric = 'bm_doubles';

  delete from public.player_ratings
  where club_id = p_club_id and metric = 'bm_doubles';

  for r in
    select g.id
    from public.session_games g
    join public.play_sessions s on s.id = g.session_id
    where s.club_id = p_club_id
      and g.status = 'finished'
      and g.winner is not null
    order by g.finished_at asc nulls last, g.seq asc, g.id asc
  loop
    perform public.apply_session_game_rating(r.id);
  end loop;
end;
$$;

-- ══════════════════════════════════════════════════════════════
-- 4. close_session · edit_locked_game 훅
-- ══════════════════════════════════════════════════════════════

create or replace function public.close_session(p_session_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sess public.play_sessions%rowtype;
begin
  select * into v_sess from public.play_sessions where id = p_session_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  perform public._bm_require_admin(v_sess.club_id);
  if v_sess.status = 'closed' then
    return;
  end if;
  update public.play_sessions
  set status = 'closed',
      closed_at = now(),
      locked_at = now(),
      display_token = null,
      state_version = state_version + 1
  where id = p_session_id;

  -- FR-I12: 잠금 후 실력 점수 일괄
  perform public.apply_session_ratings(p_session_id);
end;
$$;

create or replace function public.edit_locked_game(p_game_id uuid, p_scores jsonb, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_game public.session_games%rowtype;
  v_sess public.play_sessions%rowtype;
  v_uid uuid;
  v_t1 int := 0;
  v_t2 int := 0;
  v_winner smallint;
  e jsonb;
begin
  select * into v_game from public.session_games where id = p_game_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  select * into v_sess from public.play_sessions where id = v_game.session_id;
  v_uid := public._bm_require_admin(v_sess.club_id);
  if v_sess.locked_at is null and v_sess.status = 'open' then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;
  if nullif(btrim(coalesce(p_reason, '')), '') is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if p_scores is null or jsonb_typeof(p_scores) <> 'array' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  for e in select value from jsonb_array_elements(p_scores) loop
    if (e->>'t1')::int > (e->>'t2')::int then v_t1 := v_t1 + 1;
    elsif (e->>'t2')::int > (e->>'t1')::int then v_t2 := v_t2 + 1;
    end if;
  end loop;
  v_winner := case when v_t1 = v_t2 then null when v_t1 > v_t2 then 1 else 2 end;

  insert into public.session_game_edits (game_id, edited_by, before, after, reason)
  values (
    p_game_id, v_uid,
    jsonb_build_object('scores', v_game.scores, 'winner', v_game.winner),
    jsonb_build_object('scores', p_scores, 'winner', v_winner),
    p_reason
  );

  update public.session_games
  set scores = p_scores,
      winner = v_winner,
      updated_by = v_uid,
      updated_at = now()
  where id = p_game_id;

  -- FR-I12: 운영진 수정 시 재계산
  perform public.rebuild_bm_doubles(v_sess.club_id);
end;
$$;

-- ══════════════════════════════════════════════════════════════
-- 5. 오늘 기록 · 급수별 랭킹 RPC
-- ══════════════════════════════════════════════════════════════

create or replace function public.get_session_recap(p_session_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_sess public.play_sessions%rowtype;
  v_players jsonb;
  v_pairs jsonb;
begin
  select * into v_sess from public.play_sessions where id = p_session_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_member(v_sess.club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'user_id', x.user_id,
      'name', x.name,
      'grade', x.grade,
      'games', x.games,
      'wins', x.wins,
      'rating', x.rating,
      'delta', x.delta
    )
    order by x.wins desc, x.games desc, x.name
  ), '[]'::jsonb)
  into v_players
  from (
    select
      sp.user_id,
      coalesce(nullif(trim(cm.display_name), ''), p.nickname, '—') as name,
      mg.grade,
      sp.games_played as games,
      (
        select count(*)::int
        from public.session_games g
        where g.session_id = p_session_id
          and g.status = 'finished'
          and (
            (g.winner = 1 and sp.user_id = any (g.team1))
            or (g.winner = 2 and sp.user_id = any (g.team2))
          )
      ) as wins,
      pr.value as rating,
      coalesce((
        select sum(re.delta)
        from public.rating_events re
        join public.session_games g on g.id = re.session_game_id
        where re.club_id = v_sess.club_id
          and re.user_id = sp.user_id
          and re.metric = 'bm_doubles'
          and g.session_id = p_session_id
      ), 0) as delta
    from public.session_players sp
    join public.profiles p on p.id = sp.user_id
    left join public.club_members cm
      on cm.club_id = v_sess.club_id and cm.user_id = sp.user_id
    left join public.member_grades mg
      on mg.club_id = v_sess.club_id and mg.user_id = sp.user_id
    left join public.player_ratings pr
      on pr.club_id = v_sess.club_id and pr.user_id = sp.user_id and pr.metric = 'bm_doubles'
    where sp.session_id = p_session_id
  ) x;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'a_id', y.a_id,
      'a_name', y.a_name,
      'b_id', y.b_id,
      'b_name', y.b_name,
      'games', y.games,
      'wins', y.wins
    )
    order by y.games desc, y.wins desc
  ), '[]'::jsonb)
  into v_pairs
  from (
    select
      z.a_id,
      z.b_id,
      coalesce(nullif(trim(cma.display_name), ''), pa.nickname, '—') as a_name,
      coalesce(nullif(trim(cmb.display_name), ''), pb.nickname, '—') as b_name,
      z.games,
      z.wins
    from (
      select
        least(p1, p2) as a_id,
        greatest(p1, p2) as b_id,
        count(*)::int as games,
        count(*) filter (where won)::int as wins
      from (
        select g.team1[1] as p1, g.team1[2] as p2, (g.winner = 1) as won
        from public.session_games g
        where g.session_id = p_session_id and g.status = 'finished'
        union all
        select g.team2[1], g.team2[2], (g.winner = 2)
        from public.session_games g
        where g.session_id = p_session_id and g.status = 'finished'
      ) pairs
      group by least(p1, p2), greatest(p1, p2)
      order by count(*) desc, count(*) filter (where won) desc
      limit 10
    ) z
    join public.profiles pa on pa.id = z.a_id
    join public.profiles pb on pb.id = z.b_id
    left join public.club_members cma
      on cma.club_id = v_sess.club_id and cma.user_id = z.a_id
    left join public.club_members cmb
      on cmb.club_id = v_sess.club_id and cmb.user_id = z.b_id
  ) y;

  return jsonb_build_object(
    'session_id', p_session_id,
    'club_id', v_sess.club_id,
    'status', v_sess.status,
    'players', v_players,
    'frequent_pairs', v_pairs
  );
end;
$$;

create or replace function public.get_bm_grade_leaderboard(
  p_club_id uuid,
  p_grade text default null,
  p_limit int default 50,
  p_offset int default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_club_member(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'rank', x.rank,
        'user_id', x.user_id,
        'name', x.name,
        'grade', x.grade,
        'value', x.value,
        'games', x.games,
        'wins', x.wins,
        'provisional', x.provisional,
        'delta_30d', x.delta_30d
      )
      order by x.sort_rank
    )
    from (
      select
        case when pr.provisional then null
             else dense_rank() over (
               partition by case when pr.provisional then 1 else 0 end
               order by pr.value desc nulls last, pr.games desc, pr.user_id
             )::int
        end as rank,
        pr.user_id,
        coalesce(nullif(trim(cm.display_name), ''), p.nickname, '—') as name,
        mg.grade,
        pr.value,
        pr.games,
        pr.provisional,
        coalesce((
          select sum(re.delta)
          from public.rating_events re
          where re.club_id = pr.club_id
            and re.user_id = pr.user_id
            and re.metric = 'bm_doubles'
            and re.created_at >= now() - interval '30 days'
        ), 0) as delta_30d,
        (
          select count(*)::int
          from public.session_games g
          join public.play_sessions s on s.id = g.session_id
          where s.club_id = pr.club_id
            and g.status = 'finished'
            and (
              (g.winner = 1 and pr.user_id = any (g.team1))
              or (g.winner = 2 and pr.user_id = any (g.team2))
            )
        ) as wins,
        row_number() over (
          order by case when pr.provisional then 1 else 0 end,
                   pr.value desc nulls last,
                   pr.games desc,
                   pr.user_id
        ) as sort_rank
      from public.player_ratings pr
      join public.profiles p on p.id = pr.user_id
      join public.club_members cm
        on cm.club_id = pr.club_id and cm.user_id = pr.user_id and cm.status = 'active'
      left join public.member_grades mg
        on mg.club_id = pr.club_id and mg.user_id = pr.user_id
      where pr.club_id = p_club_id
        and pr.metric = 'bm_doubles'
        and (p_grade is null or mg.grade = p_grade)
      order by case when pr.provisional then 1 else 0 end,
               pr.value desc nulls last,
               pr.games desc,
               pr.user_id
      limit greatest(1, least(coalesce(p_limit, 50), 200))
      offset greatest(0, coalesce(p_offset, 0))
    ) x
  ), '[]'::jsonb);
end;
$$;

-- leaderboard 스냅샷: bm_doubles wins는 session_games 기준
create or replace function public._snapshot_leaderboard(
  p_club_id uuid,
  p_metric public.rating_metric default 'elo',
  p_limit int default 200,
  p_offset int default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_handicap boolean := p_metric in ('handicap_screen', 'handicap_field');
  v_bm boolean := p_metric = 'bm_doubles';
begin
  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'rank', x.rank,
        'user', x.user,
        'value', x.value,
        'games', x.games,
        'provisional', x.provisional,
        'delta_30d', x.delta_30d,
        'wins', x.wins
      )
      order by x.sort_rank
    )
    from (
      select
        case when pr.provisional then null
             else dense_rank() over (
               partition by case when pr.provisional then 1 else 0 end
               order by
                 case when v_handicap then pr.value end asc nulls last,
                 case when not v_handicap then pr.value end desc nulls last,
                 pr.games desc,
                 pr.user_id
             )::int
        end as rank,
        jsonb_build_object(
          'id', pr.user_id,
          'nickname', p.nickname
        ) as user,
        pr.value,
        pr.games,
        pr.provisional,
        coalesce((
          select sum(re.delta)
          from public.rating_events re
          where re.club_id = pr.club_id
            and re.user_id = pr.user_id
            and re.metric = pr.metric
            and re.created_at >= now() - interval '30 days'
        ), 0) as delta_30d,
        case
          when v_handicap then null
          when v_bm then (
            select count(*)::int
            from public.session_games g
            join public.play_sessions s on s.id = g.session_id
            where s.club_id = pr.club_id
              and g.status = 'finished'
              and (
                (g.winner = 1 and pr.user_id = any (g.team1))
                or (g.winner = 2 and pr.user_id = any (g.team2))
              )
          )
          else (
            select count(*)::int
            from public.match_participants mp
            join public.matches m on m.id = mp.match_id
            where m.club_id = pr.club_id
              and m.sport = 'jokgu'
              and m.status = 'confirmed'
              and mp.user_id = pr.user_id
              and mp.result = 1
          )
        end as wins,
        row_number() over (
          order by case when pr.provisional then 1 else 0 end,
                   case when v_handicap then pr.value end asc nulls last,
                   case when not v_handicap then pr.value end desc nulls last,
                   pr.games desc,
                   pr.user_id
        ) as sort_rank
      from public.player_ratings pr
      join public.profiles p on p.id = pr.user_id
      join public.club_members cm
        on cm.club_id = pr.club_id and cm.user_id = pr.user_id and cm.status = 'active'
      where pr.club_id = p_club_id
        and pr.metric = p_metric
      order by case when pr.provisional then 1 else 0 end,
               case when v_handicap then pr.value end asc nulls last,
               case when not v_handicap then pr.value end desc nulls last,
               pr.games desc,
               pr.user_id
      limit greatest(1, least(coalesce(p_limit, 50), 200))
      offset greatest(0, coalesce(p_offset, 0))
    ) x
  ), '[]'::jsonb);
end;
$$;

-- ══════════════════════════════════════════════════════════════
-- 6. privileges
-- ══════════════════════════════════════════════════════════════

revoke all on function public._snapshot_leaderboard(uuid, public.rating_metric, int, int)
  from public, anon, authenticated;
revoke all on function public._elo_margin_weight_from_bm_scores(jsonb, int, int)
  from public, anon, authenticated;
revoke all on function public.apply_session_game_rating(uuid)
  from public, anon, authenticated;
revoke all on function public.apply_session_ratings(uuid)
  from public, anon, authenticated;
revoke all on function public.rebuild_bm_doubles(uuid)
  from public, anon, authenticated;
revoke all on function public.get_session_recap(uuid)
  from public, anon, authenticated;
revoke all on function public.get_bm_grade_leaderboard(uuid, text, int, int)
  from public, anon, authenticated;

grant execute on function public.apply_session_game_rating(uuid) to service_role;
grant execute on function public.apply_session_ratings(uuid) to service_role;
grant execute on function public.rebuild_bm_doubles(uuid) to service_role;
grant execute on function public.get_session_recap(uuid) to authenticated;
grant execute on function public.get_bm_grade_leaderboard(uuid, text, int, int) to authenticated;

-- close_session / edit_locked_game grants는 0080과 동일하게 유지
revoke all on function public.close_session(uuid) from public, anon, authenticated;
revoke all on function public.edit_locked_game(uuid, jsonb, text) from public, anon, authenticated;
grant execute on function public.close_session(uuid) to authenticated;
grant execute on function public.edit_locked_game(uuid, jsonb, text) to authenticated;

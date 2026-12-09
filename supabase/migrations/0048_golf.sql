-- T-041: golf_rounds·golf_scores, submit_golf_round, handicap rating (WHS)

-- ── tables ─────────────────────────────────────────────────
create table public.golf_rounds (
  match_id uuid primary key references public.matches on delete cascade,
  round_kind text not null check (round_kind in ('screen', 'field')),
  course_name text not null,
  holes int not null check (holes in (9, 18)),
  par int not null,
  course_rating numeric,
  slope_rating int
);

create table public.golf_scores (
  match_id uuid not null references public.matches on delete cascade,
  user_id uuid not null references public.profiles,
  gross int not null check (gross between 18 and 200),
  hole_scores int[],
  mulligans_used int not null default 0,
  primary key (match_id, user_id)
);

-- ── WHS helpers (packages/core/rating/handicap.ts) ───────────
create or replace function public._round1(p numeric)
returns numeric
language sql
immutable
as $$
  select round(p * 10) / 10::numeric;
$$;

create or replace function public._whs_selection(p_n int)
returns table(sel_count int, adjustment numeric)
language plpgsql
immutable
as $$
begin
  if p_n < 3 then
    return;
  elsif p_n = 3 then
    return query select 1, (-2)::numeric;
  elsif p_n = 4 then
    return query select 1, (-1)::numeric;
  elsif p_n = 5 then
    return query select 1, 0::numeric;
  elsif p_n = 6 then
    return query select 2, (-1)::numeric;
  elsif p_n <= 8 then
    return query select 2, 0::numeric;
  elsif p_n <= 11 then
    return query select 3, 0::numeric;
  elsif p_n <= 14 then
    return query select 4, 0::numeric;
  elsif p_n <= 16 then
    return query select 5, 0::numeric;
  elsif p_n <= 18 then
    return query select 6, 0::numeric;
  elsif p_n = 19 then
    return query select 7, 0::numeric;
  else
    return query select 8, 0::numeric;
  end if;
end;
$$;

create or replace function public._golf_round_differential(
  p_gross int,
  p_par int,
  p_course_rating numeric,
  p_slope_rating int
)
returns numeric
language sql
immutable
as $$
  select case
    when p_course_rating is not null
      and p_slope_rating is not null
      and p_slope_rating <> 0
    then (113::numeric / p_slope_rating::numeric) * (p_gross - p_course_rating)
    else (p_gross - p_par)::numeric
  end;
$$;

create or replace function public._golf_handicap_from_differentials(p_diffs numeric[])
returns numeric
language plpgsql
immutable
as $$
declare
  v_window numeric[];
  v_n int;
  v_sel record;
  v_lowest numeric[];
  v_avg numeric;
begin
  if p_diffs is null or array_length(p_diffs, 1) is null then
    return null;
  end if;
  if array_length(p_diffs, 1) > 20 then
    v_window := p_diffs[(array_length(p_diffs, 1) - 19):(array_length(p_diffs, 1))];
  else
    v_window := p_diffs;
  end if;
  v_n := array_length(v_window, 1);
  select * into v_sel from public._whs_selection(v_n);
  if not found then
    return null;
  end if;
  select coalesce(array_agg(d order by d), array[]::numeric[])
    into v_lowest
  from (
    select unnest(v_window) as d
    order by d
    limit v_sel.sel_count
  ) s;
  if coalesce(array_length(v_lowest, 1), 0) < v_sel.sel_count then
    return null;
  end if;
  v_avg := (select avg(x) from unnest(v_lowest) as t(x)) + v_sel.adjustment;
  return public._round1(v_avg);
end;
$$;

create or replace function public._golf_metric_for_kind(p_kind text)
returns public.rating_metric
language sql
immutable
as $$
  select case
    when p_kind = 'screen' then 'handicap_screen'::public.rating_metric
    else 'handicap_field'::public.rating_metric
  end;
$$;

create or replace function public._golf_kind_for_metric(p_metric public.rating_metric)
returns text
language sql
immutable
as $$
  select case
    when p_metric = 'handicap_screen' then 'screen'
    when p_metric = 'handicap_field' then 'field'
    else null
  end;
$$;

create or replace function public._golf_compute_handicap(
  p_club_id uuid,
  p_user_id uuid,
  p_kind text
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_settings public.club_settings%rowtype;
  r record;
  v_nine_played timestamptz[] := array[]::timestamptz[];
  v_nine_diff numeric[] := array[]::numeric[];
  v_nine_len int;
  v_i int;
  v_all_played timestamptz[] := array[]::timestamptz[];
  v_all_diff numeric[] := array[]::numeric[];
  v_diffs numeric[] := array[]::numeric[];
  v_value numeric;
  v_games int;
begin
  select * into v_settings from public.club_settings where club_id = p_club_id;

  for r in
    select
      m.played_at,
      gr.holes,
      public._golf_round_differential(
        gs.gross, gr.par, gr.course_rating, gr.slope_rating
      ) as diff
    from public.matches m
    join public.golf_rounds gr on gr.match_id = m.id
    join public.golf_scores gs on gs.match_id = m.id and gs.user_id = p_user_id
    where m.club_id = p_club_id
      and m.sport = 'golf'
      and m.status = 'confirmed'
      and gr.round_kind = p_kind
      and (
        v_settings.golf_handicap_uses_local_rules
        or (
          coalesce(jsonb_array_length(m.local_rules_applied), 0) = 0
          and gs.mulligans_used = 0
        )
      )
    order by m.played_at asc, m.created_at asc, m.id asc
  loop
    if r.holes = 9 then
      v_nine_played := array_append(v_nine_played, r.played_at);
      v_nine_diff := array_append(v_nine_diff, r.diff);
    else
      v_all_played := array_append(v_all_played, r.played_at);
      v_all_diff := array_append(v_all_diff, r.diff);
    end if;
  end loop;

  v_nine_len := coalesce(array_length(v_nine_played, 1), 0);
  v_i := 1;
  while v_i + 1 <= v_nine_len loop
    v_all_played := array_append(v_all_played, v_nine_played[v_i + 1]);
    v_all_diff := array_append(v_all_diff, v_nine_diff[v_i] + v_nine_diff[v_i + 1]);
    v_i := v_i + 2;
  end loop;

  if coalesce(array_length(v_all_played, 1), 0) = 0 then
    return jsonb_build_object(
      'value', null,
      'provisional', true,
      'games', 0,
      'used_count', 0
    );
  end if;

  select coalesce(array_agg(diff order by played_at), array[]::numeric[])
  into v_diffs
  from (
    select p.played_at, d.diff
    from unnest(v_all_played) with ordinality as p(played_at, idx)
    join unnest(v_all_diff) with ordinality as d(diff, idx) using (idx)
  ) x;

  v_games := coalesce(array_length(v_diffs, 1), 0);
  v_value := public._golf_handicap_from_differentials(v_diffs);

  return jsonb_build_object(
    'value', v_value,
    'provisional', v_value is null,
    'games', v_games,
    'used_count', case when v_value is null then 0 else (select sel_count from public._whs_selection(v_games) limit 1) end
  );
end;
$$;

create or replace function public.recompute_handicap(
  p_club_id uuid,
  p_user_id uuid,
  p_metric public.rating_metric
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kind text;
  v_h jsonb;
  v_value numeric;
begin
  v_kind := public._golf_kind_for_metric(p_metric);
  if v_kind is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(p_club_id::text || ':' || p_metric::text, 0)
  );

  v_h := public._golf_compute_handicap(p_club_id, p_user_id, v_kind);
  v_value := nullif(v_h->>'value', '')::numeric;

  insert into public.player_ratings as pr (
    club_id, user_id, metric, value, games, provisional, updated_at
  ) values (
    p_club_id,
    p_user_id,
    p_metric,
    coalesce(v_value, 0),
    coalesce((v_h->>'games')::int, 0),
    coalesce((v_h->>'provisional')::boolean, true),
    now()
  )
  on conflict (club_id, user_id, metric) do update
    set value = excluded.value,
        games = excluded.games,
        provisional = excluded.provisional,
        updated_at = now();
end;
$$;

-- ── apply_match_rating: 골프 핸디캡 ───────────────────────────
create or replace function public.apply_match_rating(p_match_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_match public.matches%rowtype;
  v_settings public.club_settings%rowtype;
  v_side1_avg numeric;
  v_side2_avg numeric;
  v_margin numeric := 1;
  r record;
  v_before numeric;
  v_games int;
  v_delta numeric;
  v_after numeric;
  v_e numeric;
  v_s numeric;
  v_k numeric;
  v_team_avg numeric;
  v_opp_avg numeric;
  v_kind text;
  v_metric public.rating_metric;
  v_h jsonb;
begin
  select * into v_match from public.matches where id = p_match_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_match.status is distinct from 'confirmed' then
    return;
  end if;

  if v_match.sport = 'golf' then
    select gr.round_kind into v_kind
    from public.golf_rounds gr
    where gr.match_id = p_match_id;
    if v_kind is null then
      return;
    end if;
    v_metric := public._golf_metric_for_kind(v_kind);

    perform pg_advisory_xact_lock(
      hashtextextended(v_match.club_id::text || ':' || v_metric::text, 0)
    );

    if exists (
      select 1 from public.rating_events re
      where re.match_id = p_match_id and re.metric = v_metric
    ) then
      return;
    end if;

    for r in
      select gs.user_id
      from public.golf_scores gs
      where gs.match_id = p_match_id
    loop
      v_h := public._golf_compute_handicap(v_match.club_id, r.user_id, v_kind);

      select coalesce(pr.value, 0), coalesce(pr.games, 0)
        into v_before, v_games
      from (select 1) _
      left join public.player_ratings pr
        on pr.club_id = v_match.club_id
          and pr.user_id = r.user_id
          and pr.metric = v_metric;

      v_after := coalesce(nullif(v_h->>'value', '')::numeric, 0);
      v_delta := public._round1(v_after - v_before);

      insert into public.rating_events (club_id, user_id, metric, match_id, before, delta, after)
      values (
        v_match.club_id, r.user_id, v_metric, p_match_id,
        v_before, v_delta, v_after
      );

      insert into public.player_ratings as pr (
        club_id, user_id, metric, value, games, provisional, updated_at
      ) values (
        v_match.club_id, r.user_id, v_metric, v_after,
        coalesce((v_h->>'games')::int, 0),
        coalesce((v_h->>'provisional')::boolean, true),
        now()
      )
      on conflict (club_id, user_id, metric) do update
        set value = excluded.value,
            games = excluded.games,
            provisional = excluded.provisional,
            updated_at = now();
    end loop;
    return;
  end if;

  if v_match.sport is distinct from 'jokgu' then
    return;
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(v_match.club_id::text || ':elo', 0)
  );

  if exists (
    select 1 from public.rating_events re where re.match_id = p_match_id and re.metric = 'elo'
  ) then
    return;
  end if;

  select * into v_settings from public.club_settings where club_id = v_match.club_id;

  select avg(coalesce(pr.value, 1500)) into v_side1_avg
  from public.match_participants mp
  left join public.player_ratings pr
    on pr.club_id = v_match.club_id and pr.user_id = mp.user_id and pr.metric = 'elo'
  where mp.match_id = p_match_id and mp.side = 1;

  select avg(coalesce(pr.value, 1500)) into v_side2_avg
  from public.match_participants mp
  left join public.player_ratings pr
    on pr.club_id = v_match.club_id and pr.user_id = mp.user_id and pr.metric = 'elo'
  where mp.match_id = p_match_id and mp.side = 2;

  if exists (select 1 from public.jokgu_sets where match_id = p_match_id) then
    v_margin := public._elo_margin_weight(
      p_match_id,
      coalesce(v_settings.jokgu_points_per_set, 15),
      coalesce(v_settings.jokgu_sets_to_win, 2)
    );
  end if;

  for r in
    select mp.user_id, mp.side, mp.result
    from public.match_participants mp
    where mp.match_id = p_match_id
  loop
    select coalesce(pr.value, 1500), coalesce(pr.games, 0)
      into v_before, v_games
    from (select 1) _
    left join public.player_ratings pr
      on pr.club_id = v_match.club_id and pr.user_id = r.user_id and pr.metric = 'elo';

    if r.side = 1 then
      v_team_avg := v_side1_avg;
      v_opp_avg := v_side2_avg;
    else
      v_team_avg := v_side2_avg;
      v_opp_avg := v_side1_avg;
    end if;

    v_e := public._elo_expected(v_team_avg, v_opp_avg);
    v_s := coalesce(r.result, 0);
    v_k := public._elo_k(v_games);
    v_delta := round(v_k * (v_s - v_e) * v_margin, 1);
    v_after := v_before + v_delta;

    insert into public.rating_events (club_id, user_id, metric, match_id, before, delta, after)
    values (v_match.club_id, r.user_id, 'elo', p_match_id, v_before, v_delta, v_after);

    insert into public.player_ratings as pr (club_id, user_id, metric, value, games, provisional, updated_at)
    values (
      v_match.club_id, r.user_id, 'elo', v_after, v_games + 1,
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

create or replace function public.rebuild_ratings(
  p_club_id uuid,
  p_metric public.rating_metric default 'elo'
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v_kind text;
begin
  if p_metric not in ('elo', 'handicap_screen', 'handicap_field') then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(p_club_id::text || ':' || p_metric::text, 0)
  );

  delete from public.rating_events
  where club_id = p_club_id and metric = p_metric;

  delete from public.player_ratings
  where club_id = p_club_id and metric = p_metric;

  if p_metric = 'elo' then
    for r in
      select m.id
      from public.matches m
      where m.club_id = p_club_id
        and m.sport = 'jokgu'
        and m.status = 'confirmed'
      order by m.played_at asc, m.created_at asc, m.id asc
    loop
      perform public.apply_match_rating(r.id);
    end loop;
    return;
  end if;

  v_kind := public._golf_kind_for_metric(p_metric);

  for r in
    select m.id
    from public.matches m
    join public.golf_rounds gr on gr.match_id = m.id
    where m.club_id = p_club_id
      and m.sport = 'golf'
      and m.status = 'confirmed'
      and gr.round_kind = v_kind
    order by m.played_at asc, m.created_at asc, m.id asc
  loop
    perform public.apply_match_rating(r.id);
  end loop;
end;
$$;

-- ── submit_golf_round ────────────────────────────────────────
create or replace function public.submit_golf_round(p_payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_club uuid := (p_payload->>'club_id')::uuid;
  v_event uuid := nullif(p_payload->>'event_id', '')::uuid;
  v_played timestamptz := coalesce((p_payload->>'played_at')::timestamptz, now());
  v_key uuid := nullif(p_payload->>'idempotency_key', '')::uuid;
  v_kind text := nullif(p_payload->>'round_kind', '');
  v_course text := nullif(trim(p_payload->>'course_name'), '');
  v_holes int := (p_payload->>'holes')::int;
  v_par int := (p_payload->>'par')::int;
  v_course_rating numeric := nullif(p_payload->>'course_rating', '')::numeric;
  v_slope_rating int := nullif(p_payload->>'slope_rating', '')::int;
  v_local_rules jsonb := coalesce(p_payload->'local_rules_applied', '[]'::jsonb);
  v_scores jsonb := coalesce(p_payload->'scores', '[]'::jsonb);
  v_settings public.club_settings%rowtype;
  v_admin boolean;
  v_match uuid;
  v_score jsonb;
  v_user uuid;
  v_gross int;
  v_mulligans int;
  v_hole_scores int[];
  v_has_placeholder boolean := false;
  v_notify uuid;
  v_n_scores int;
begin
  if v_uid is null then
    raise exception 'UNAUTHORIZED' using errcode = 'P0001';
  end if;
  if v_club is null or v_kind is null or v_kind not in ('screen', 'field')
    or v_course is null or v_holes is null or v_holes not in (9, 18)
    or v_par is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if not public.is_club_member(v_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  v_n_scores := jsonb_array_length(v_scores);
  if v_n_scores < 1 or v_n_scores > 4 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  if exists (
    select 1
    from (
      select (e->>'user_id')::uuid as uid
      from jsonb_array_elements(v_scores) e
    ) t
    group by uid
    having count(*) > 1
  ) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  if v_key is not null then
    select id into v_match from public.matches where idempotency_key = v_key;
    if v_match is not null then
      return v_match;
    end if;
  end if;

  select * into v_settings from public.club_settings where club_id = v_club;
  v_admin := public.is_club_admin(v_club);

  -- 일반 회원은 본인 스코어 필수. 운영진은 대신 입력 가능(월례회·대리 입력).
  if not v_admin and not exists (
    select 1
    from jsonb_array_elements(v_scores) e
    where (e->>'user_id')::uuid = v_uid
  ) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select exists (
    select 1
    from jsonb_array_elements(v_scores) e
    join public.profiles p on p.id = (e->>'user_id')::uuid
    where p.is_placeholder
  ) into v_has_placeholder;

  for v_score in select * from jsonb_array_elements(v_scores)
  loop
    v_gross := (v_score->>'gross')::int;
    if v_gross is null or v_gross < 18 or v_gross > 200 then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end loop;

  insert into public.matches (
    club_id, sport, event_id, played_at, status,
    entered_by, entered_as_admin, idempotency_key, auto_confirm_at, local_rules_applied
  ) values (
    v_club, 'golf', v_event, v_played,
    'pending',
    v_uid, v_admin, v_key,
    case
      when v_admin then null
      when v_has_placeholder then null
      when coalesce(v_settings.auto_confirm_hours, 0) <= 0 then null
      else now() + make_interval(hours => v_settings.auto_confirm_hours)
    end,
    v_local_rules
  )
  returning id into v_match;

  for v_score in select * from jsonb_array_elements(v_scores)
  loop
    v_user := (v_score->>'user_id')::uuid;
    v_gross := (v_score->>'gross')::int;
    v_mulligans := coalesce((v_score->>'mulligans_used')::int, 0);
    v_hole_scores := null;
    if v_score ? 'hole_scores' and jsonb_typeof(v_score->'hole_scores') = 'array' then
      select array_agg((x)::int)
        into v_hole_scores
      from jsonb_array_elements_text(v_score->'hole_scores') t(x);
    end if;

    insert into public.match_participants(match_id, user_id, side, result)
    values (v_match, v_user, 1, null);

    insert into public.golf_scores(
      match_id, user_id, gross, hole_scores, mulligans_used
    ) values (v_match, v_user, v_gross, v_hole_scores, v_mulligans);
  end loop;

  insert into public.golf_rounds(
    match_id, round_kind, course_name, holes, par, course_rating, slope_rating
  ) values (
    v_match, v_kind, v_course, v_holes, v_par, v_course_rating, v_slope_rating
  );

  if v_admin then
    update public.matches set status = 'confirmed' where id = v_match;
  else
    for v_notify in
      select mp.user_id
      from public.match_participants mp
      join public.profiles p on p.id = mp.user_id
      where mp.match_id = v_match
        and mp.user_id is distinct from v_uid
        and not p.is_placeholder
    loop
      perform public.enqueue_notification(
        v_notify,
        v_club,
        'match.confirm_request',
        'push.match.confirm_request.title',
        'push.match.confirm_request.body',
        jsonb_build_object('match_id', v_match),
        '/match/' || v_match::text,
        'match.confirm_request:' || v_match::text
      );
    end loop;
  end if;

  return v_match;
end;
$$;

-- ── merge_member_* (golf_scores) ─────────────────────────────
create or replace function public.merge_member_reference_targets()
returns table(table_name text, column_name text)
language sql
immutable
as $$
  values
    ('club_members', 'user_id'),
    ('club_members', 'removed_by'),
    ('invites', 'created_by'),
    ('term_officers', 'user_id'),
    ('home_layouts', 'published_by'),
    ('audit_logs', 'actor_id'),
    ('clubs', 'created_by'),
    ('club_settings', 'payer_user_id'),
    ('roster_links', 'placeholder_id'),
    ('roster_links', 'created_by'),
    ('roster_links', 'claimed_by'),
    ('member_private', 'user_id'),
    ('member_private', 'updated_by'),
    ('profiles', 'merged_into'),
    ('events', 'created_by'),
    ('event_facilitators', 'user_id'),
    ('event_rsvps', 'user_id'),
    ('attendance', 'user_id'),
    ('attendance', 'checked_by'),
    ('no_shows', 'user_id'),
    ('notices', 'created_by'),
    ('notice_reads', 'user_id'),
    ('push_tokens', 'user_id'),
    ('notification_prefs', 'user_id'),
    ('notifications', 'user_id'),
    ('dues_items', 'created_by'),
    ('dues_payments', 'user_id'),
    ('dues_payments', 'marked_by'),
    ('sponsorships', 'sponsor_user_id'),
    ('sponsorships', 'recorded_by'),
    ('team_sheets', 'created_by'),
    ('team_sheets', 'updated_by'),
    ('team_slots', 'user_id'),
    ('matches', 'entered_by'),
    ('match_participants', 'user_id'),
    ('match_confirmations', 'user_id'),
    ('match_disputes', 'opened_by'),
    ('match_disputes', 'resolved_by'),
    ('player_ratings', 'user_id'),
    ('golf_scores', 'user_id')
$$;

create or replace function public.merge_member_composite_key_targets()
returns table(table_name text, column_name text)
language sql
immutable
as $$
  values
    ('club_members', 'user_id'),
    ('term_officers', 'user_id'),
    ('member_private', 'user_id'),
    ('event_facilitators', 'user_id'),
    ('event_rsvps', 'user_id'),
    ('attendance', 'user_id'),
    ('no_shows', 'user_id'),
    ('notice_reads', 'user_id'),
    ('notification_prefs', 'user_id'),
    ('dues_payments', 'user_id'),
    ('profiles', 'merged_into'),
    ('team_slots', 'user_id'),
    ('match_participants', 'user_id'),
    ('match_confirmations', 'user_id'),
    ('player_ratings', 'user_id'),
    ('golf_scores', 'user_id')
$$;

create or replace function public.merge_member_references(
  p_from uuid,
  p_to uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
begin
  if p_from is null or p_to is null or p_from = p_to then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  for r in select * from public.merge_member_reference_targets() loop
    if r.table_name = 'club_members' and r.column_name = 'user_id' then
      update public.club_members f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.club_members t where t.club_id = f.club_id and t.user_id = p_to);
      delete from public.club_members where user_id = p_from;
    elsif r.table_name = 'term_officers' and r.column_name = 'user_id' then
      update public.term_officers f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.term_officers t where t.term_id = f.term_id and t.user_id = p_to);
      delete from public.term_officers where user_id = p_from;
    elsif r.table_name = 'member_private' and r.column_name = 'user_id' then
      update public.member_private f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.member_private t where t.club_id = f.club_id and t.user_id = p_to);
      delete from public.member_private where user_id = p_from;
    elsif r.table_name = 'event_facilitators' and r.column_name = 'user_id' then
      update public.event_facilitators f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.event_facilitators t where t.event_id = f.event_id and t.user_id = p_to);
      delete from public.event_facilitators where user_id = p_from;
    elsif r.table_name = 'event_rsvps' and r.column_name = 'user_id' then
      update public.event_rsvps f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.event_rsvps t where t.event_id = f.event_id and t.user_id = p_to);
      delete from public.event_rsvps where user_id = p_from;
    elsif r.table_name = 'attendance' and r.column_name = 'user_id' then
      update public.attendance f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.attendance t where t.event_id = f.event_id and t.user_id = p_to);
      delete from public.attendance where user_id = p_from;
    elsif r.table_name = 'no_shows' and r.column_name = 'user_id' then
      update public.no_shows f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.no_shows t where t.event_id = f.event_id and t.user_id = p_to);
      delete from public.no_shows where user_id = p_from;
    elsif r.table_name = 'notice_reads' and r.column_name = 'user_id' then
      update public.notice_reads f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.notice_reads t where t.notice_id = f.notice_id and t.user_id = p_to);
      delete from public.notice_reads where user_id = p_from;
    elsif r.table_name = 'notification_prefs' and r.column_name = 'user_id' then
      delete from public.notification_prefs where user_id = p_from
        and exists (select 1 from public.notification_prefs t where t.user_id = p_to);
      update public.notification_prefs set user_id = p_to where user_id = p_from;
    elsif r.table_name = 'dues_payments' and r.column_name = 'user_id' then
      update public.dues_payments t
      set paid = (t.paid or f.paid),
          paid_at = case
            when (t.paid or f.paid) and not (t.paid and f.paid) then
              case when f.paid then f.paid_at else t.paid_at end
            when t.paid and f.paid then coalesce(t.paid_at, f.paid_at)
            else null end,
          memo = case when f.paid and not t.paid then f.memo when t.paid and not f.paid then t.memo else coalesce(t.memo, f.memo) end,
          marked_by = case when f.paid and not t.paid then f.marked_by when t.paid then t.marked_by else coalesce(t.marked_by, f.marked_by) end
      from public.dues_payments f
      where f.user_id = p_from and t.user_id = p_to and t.item_id = f.item_id;
      delete from public.dues_payments f using public.dues_payments t
      where f.user_id = p_from and t.user_id = p_to and t.item_id = f.item_id;
      update public.dues_payments set user_id = p_to where user_id = p_from;
    elsif r.table_name = 'team_slots' and r.column_name = 'user_id' then
      update public.team_slots f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.team_slots t where t.sheet_id = f.sheet_id and t.user_id = p_to);
      delete from public.team_slots where user_id = p_from;
    elsif r.table_name = 'match_participants' and r.column_name = 'user_id' then
      update public.match_participants f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.match_participants t where t.match_id = f.match_id and t.user_id = p_to);
      delete from public.match_participants where user_id = p_from;
    elsif r.table_name = 'golf_scores' and r.column_name = 'user_id' then
      update public.golf_scores f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.golf_scores t where t.match_id = f.match_id and t.user_id = p_to);
      delete from public.golf_scores where user_id = p_from;
    elsif r.table_name = 'match_confirmations' and r.column_name = 'user_id' then
      update public.match_confirmations f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.match_confirmations t where t.match_id = f.match_id and t.user_id = p_to);
      delete from public.match_confirmations where user_id = p_from;
    elsif r.table_name = 'player_ratings' and r.column_name = 'user_id' then
      delete from public.player_ratings f
      where f.user_id = p_from
        and exists (
          select 1 from public.player_ratings t
          where t.club_id = f.club_id and t.user_id = p_to and t.metric = f.metric
        );
      update public.player_ratings set user_id = p_to where user_id = p_from;
    elsif r.table_name = 'profiles' and r.column_name = 'merged_into' then
      update public.profiles set merged_into = p_to where merged_into = p_from;
    else
      execute format(
        'update public.%I set %I = $1 where %I = $2',
        r.table_name, r.column_name, r.column_name
      ) using p_to, p_from;
    end if;
  end loop;

  update public.profiles
  set merged_into = p_to,
      is_placeholder = false,
      deleted_at = coalesce(deleted_at, now())
  where id = p_from;
end;
$$;

-- ── RLS ─────────────────────────────────────────────────────
alter table public.golf_rounds enable row level security;
alter table public.golf_scores enable row level security;

create policy golf_rounds_select on public.golf_rounds
  for select using (
    exists (
      select 1 from public.matches m
      where m.id = match_id and public.is_club_member(m.club_id)
    )
  );
create policy golf_rounds_write on public.golf_rounds
  for all using (
    exists (
      select 1 from public.matches m
      where m.id = match_id
        and (m.entered_by = auth.uid() or public.is_club_admin(m.club_id))
        and m.status in ('draft', 'pending')
    )
  )
  with check (
    exists (
      select 1 from public.matches m
      where m.id = match_id
        and (m.entered_by = auth.uid() or public.is_club_admin(m.club_id))
        and m.status in ('draft', 'pending')
    )
  );

create policy golf_scores_select on public.golf_scores
  for select using (
    exists (
      select 1 from public.matches m
      where m.id = match_id and public.is_club_member(m.club_id)
    )
  );
create policy golf_scores_write on public.golf_scores
  for all using (
    exists (
      select 1 from public.matches m
      where m.id = match_id
        and (m.entered_by = auth.uid() or public.is_club_admin(m.club_id))
        and m.status in ('draft', 'pending')
    )
  )
  with check (
    exists (
      select 1 from public.matches m
      where m.id = match_id
        and (m.entered_by = auth.uid() or public.is_club_admin(m.club_id))
        and m.status in ('draft', 'pending')
    )
  );

revoke all on table public.golf_rounds from public, anon, authenticated;
revoke all on table public.golf_scores from public, anon, authenticated;
grant select on table public.golf_rounds to authenticated;
grant select on table public.golf_scores to authenticated;

revoke all on function public._round1(numeric) from public, anon, authenticated;
revoke all on function public._whs_selection(int) from public, anon, authenticated;
revoke all on function public._golf_round_differential(int, int, numeric, int) from public, anon, authenticated;
revoke all on function public._golf_handicap_from_differentials(numeric[]) from public, anon, authenticated;
revoke all on function public._golf_metric_for_kind(text) from public, anon, authenticated;
revoke all on function public._golf_kind_for_metric(public.rating_metric) from public, anon, authenticated;
revoke all on function public._golf_compute_handicap(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.recompute_handicap(uuid, uuid, public.rating_metric) from public, anon, authenticated;
revoke all on function public.submit_golf_round(jsonb) from public, anon, authenticated;

grant execute on function public.recompute_handicap(uuid, uuid, public.rating_metric) to service_role;
grant execute on function public.submit_golf_round(jsonb) to authenticated;
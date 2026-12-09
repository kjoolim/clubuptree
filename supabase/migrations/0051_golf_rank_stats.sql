-- T-045: 골프 랭킹(핸디 낮을수록 상위) · get_member_stats 골프 통계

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
begin
  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'rank', x.rank,
        'user', x.user,
        'value', x.value,
        'games', x.games,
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

drop function if exists public.get_member_stats(uuid, uuid, public.sport_code);

create or replace function public.get_member_stats(
  p_club_id uuid,
  p_user_id uuid,
  p_sport public.sport_code default 'jokgu',
  p_metric public.rating_metric default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_series jsonb;
  v_recent jsonb;
  v_stats jsonb;
  v_h2h jsonb;
  v_wins int;
  v_losses int;
  v_games int;
  v_best jsonb;
  v_metric public.rating_metric;
  v_avg_gross numeric;
  v_best_gross int;
  v_rounds jsonb;
begin
  if v_uid is null then
    raise exception 'UNAUTHORIZED' using errcode = 'P0001';
  end if;
  if p_club_id is null or p_user_id is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if not public.is_club_member(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  v_metric := case
    when p_sport = 'golf' then coalesce(p_metric, 'handicap_screen'::public.rating_metric)
    else 'elo'::public.rating_metric
  end;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'at', re.created_at,
      'value', re.after,
      'delta', re.delta,
      'match_id', re.match_id
    ) order by re.created_at
  ), '[]'::jsonb)
  into v_series
  from public.rating_events re
  where re.club_id = p_club_id
    and re.user_id = p_user_id
    and re.metric = v_metric;

  if p_sport = 'golf' then
    select coalesce(jsonb_agg(to_jsonb(r) order by r.played_at desc), '[]'::jsonb)
    into v_recent
    from (
      select
        m.id,
        m.played_at,
        m.status,
        gs.gross,
        gr.round_kind
      from public.matches m
      join public.golf_scores gs on gs.match_id = m.id and gs.user_id = p_user_id
      join public.golf_rounds gr on gr.match_id = m.id
      where m.club_id = p_club_id
        and m.sport = 'golf'
        and m.status = 'confirmed'
      order by m.played_at desc
      limit 20
    ) r;

    select coalesce(jsonb_agg(to_jsonb(rr) order by rr.played_at desc), '[]'::jsonb)
    into v_rounds
    from (
      select
        m.id as match_id,
        m.played_at,
        gs.gross,
        gr.round_kind
      from public.matches m
      join public.golf_scores gs on gs.match_id = m.id and gs.user_id = p_user_id
      join public.golf_rounds gr on gr.match_id = m.id
      where m.club_id = p_club_id
        and m.sport = 'golf'
        and m.status = 'confirmed'
      order by m.played_at desc
      limit 5
    ) rr;

    select
      count(*)::int,
      round(avg(gs.gross)::numeric, 1),
      min(gs.gross)::int
    into v_games, v_avg_gross, v_best_gross
    from public.golf_scores gs
    join public.matches m on m.id = gs.match_id
    where m.club_id = p_club_id
      and m.sport = 'golf'
      and m.status = 'confirmed'
      and gs.user_id = p_user_id;

    v_wins := 0;
    v_losses := 0;
    v_best := null;

    v_stats := jsonb_build_object(
      'games', coalesce(v_games, 0),
      'wins', 0,
      'losses', 0,
      'win_rate', 0,
      'best_partner', null,
      'avg_gross', v_avg_gross,
      'best_gross', v_best_gross,
      'recent_rounds', coalesce(v_rounds, '[]'::jsonb)
    );

    v_h2h := '[]'::jsonb;
  else
    select coalesce(jsonb_agg(to_jsonb(r) order by r.played_at desc), '[]'::jsonb)
    into v_recent
    from (
      select m.id, m.played_at, m.status, mp.result, mp.side
      from public.matches m
      join public.match_participants mp on mp.match_id = m.id and mp.user_id = p_user_id
      where m.club_id = p_club_id and m.sport = p_sport and m.status = 'confirmed'
      order by m.played_at desc
      limit 20
    ) r;

    select
      count(*)::int,
      count(*) filter (where mp.result = 1)::int,
      count(*) filter (where mp.result = 0)::int
    into v_games, v_wins, v_losses
    from public.match_participants mp
    join public.matches m on m.id = mp.match_id
    where m.club_id = p_club_id and m.sport = p_sport and m.status = 'confirmed' and mp.user_id = p_user_id;

    select jsonb_build_object(
      'partner_id', partner.user_id,
      'nickname', p.nickname,
      'wins', partner.wins,
      'games', partner.games,
      'win_rate', case when partner.games > 0 then round(partner.wins::numeric / partner.games, 3) else 0 end
    )
    into v_best
    from (
      select o.user_id,
             count(*)::int as games,
             count(*) filter (where me.result = 1)::int as wins
      from public.match_participants me
      join public.matches m on m.id = me.match_id
      join public.match_participants o
        on o.match_id = me.match_id and o.side = me.side and o.user_id <> me.user_id
      where me.user_id = p_user_id
        and m.club_id = p_club_id
        and m.sport = p_sport
        and m.status = 'confirmed'
      group by o.user_id
      order by (count(*) filter (where me.result = 1))::numeric / nullif(count(*), 0) desc nulls last,
               count(*) desc
      limit 1
    ) partner
    join public.profiles p on p.id = partner.user_id;

    v_stats := jsonb_build_object(
      'games', coalesce(v_games, 0),
      'wins', coalesce(v_wins, 0),
      'losses', coalesce(v_losses, 0),
      'win_rate', case when coalesce(v_games, 0) > 0
        then round(v_wins::numeric / v_games, 3) else 0 end,
      'best_partner', v_best
    );

    select coalesce(jsonb_agg(to_jsonb(h) order by h.games desc), '[]'::jsonb)
    into v_h2h
    from (
      select o.user_id,
             p.nickname,
             count(*)::int as games,
             count(*) filter (where me.result = 1)::int as wins,
             count(*) filter (where me.result = 0)::int as losses
      from public.match_participants me
      join public.matches m on m.id = me.match_id
      join public.match_participants o
        on o.match_id = me.match_id and o.side <> me.side
      join public.profiles p on p.id = o.user_id
      where me.user_id = p_user_id
        and m.club_id = p_club_id
        and m.sport = p_sport
        and m.status = 'confirmed'
      group by o.user_id, p.nickname
      order by count(*) desc
      limit 10
    ) h;
  end if;

  return jsonb_build_object(
    'rating_series', coalesce(v_series, '[]'::jsonb),
    'recent', coalesce(v_recent, '[]'::jsonb),
    'stats', coalesce(v_stats, '{}'::jsonb),
    'head_to_head', coalesce(v_h2h, '[]'::jsonb)
  );
end;
$$;

revoke all on function public.get_member_stats(uuid, uuid, public.sport_code, public.rating_metric)
  from public, anon, authenticated;
grant execute on function public.get_member_stats(uuid, uuid, public.sport_code, public.rating_metric)
  to authenticated;
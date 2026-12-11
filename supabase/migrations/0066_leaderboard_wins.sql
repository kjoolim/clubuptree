-- SCR-301 랭킹 줄 "24경기 · 18승" (FR-B04, 목업 Ranking): get_leaderboard 행에 wins 추가.
-- 족구(elo)는 확정된 경기의 승리 수(전체 기간, player_ratings.games와 같은 범위). 골프 핸디는 null.
-- 이미 마감된 시즌의 final_standings에는 wins가 없을 수 있어 앱은 선택값으로 읽는다.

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
        case when v_handicap then null else (
          select count(*)::int
          from public.match_participants mp
          join public.matches m on m.id = mp.match_id
          where m.club_id = pr.club_id
            and m.sport = 'jokgu'
            and m.status = 'confirmed'
            and mp.user_id = pr.user_id
            and mp.result = 1
        ) end as wins,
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

revoke all on function public._snapshot_leaderboard(uuid, public.rating_metric, int, int)
  from public, anon, authenticated;
revoke all on function public.get_leaderboard(uuid, public.rating_metric, uuid, int, int)
  from public, anon, authenticated;
grant execute on function public.get_leaderboard(uuid, public.rating_metric, uuid, int, int)
  to authenticated;

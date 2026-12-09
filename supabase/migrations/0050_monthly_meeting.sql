-- T-044: 월례회 bulk 입력 · 대회 순위 (FR-B03, B13)

-- 명예의 전당·피드 연동 자리 (feed_items: T-052)
create or replace function public.hook_tournament_results(p_event_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  -- TODO(T-052): feed_items / hall_of_fame 블록 반영
  perform 1 from public.events e where e.id = p_event_id;
end;
$$;

revoke all on function public.hook_tournament_results(uuid) from public, anon, authenticated;

-- ── submit_bulk_results ──────────────────────────────────────
create or replace function public.submit_bulk_results(p_event_id uuid, p_matches jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_club uuid;
  v_kind text;
  v_match jsonb;
  v_payload jsonb;
  v_ids uuid[] := '{}';
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'UNAUTHORIZED' using errcode = 'P0001';
  end if;
  if p_event_id is null or p_matches is null or jsonb_typeof(p_matches) <> 'array' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select e.club_id, e.kind
    into v_club, v_kind
  from public.events e
  where e.id = p_event_id;

  if v_club is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_member(v_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(v_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  for v_match in select * from jsonb_array_elements(p_matches)
  loop
    v_payload := v_match || jsonb_build_object(
      'club_id', v_club::text,
      'event_id', p_event_id::text
    );
    v_id := public.submit_golf_round(v_payload);
    v_ids := array_append(v_ids, v_id);
  end loop;

  perform public.hook_tournament_results(p_event_id);

  return to_jsonb(v_ids);
end;
$$;

revoke all on function public.submit_bulk_results(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.submit_bulk_results(uuid, jsonb) to authenticated;

-- ── get_tournament_standings ─────────────────────────────────
create or replace function public.get_tournament_standings(p_event_id uuid, p_mode text default 'gross')
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_club uuid;
  v_mode text := lower(coalesce(p_mode, 'gross'));
  v_rows jsonb;
begin
  if auth.uid() is null then
    raise exception 'UNAUTHORIZED' using errcode = 'P0001';
  end if;
  if v_mode not in ('gross', 'net') then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select e.club_id into v_club from public.events e where e.id = p_event_id;
  if v_club is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_member(v_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  with per_user as (
    select
      gs.user_id,
      min(gs.gross)::int as gross,
      (array_agg(gr.round_kind order by gs.gross, m.played_at))[1] as round_kind
    from public.matches m
    join public.golf_scores gs on gs.match_id = m.id
    join public.golf_rounds gr on gr.match_id = m.id
    where m.event_id = p_event_id
      and m.sport = 'golf'
      and m.status = 'confirmed'
    group by gs.user_id
  ),
  rated as (
    select
      pu.user_id,
      pu.gross,
      coalesce(
        pr.value::numeric,
        0::numeric
      ) as handicap,
      case pu.round_kind
        when 'screen' then 'handicap_screen'
        else 'handicap_field'
      end as handicap_metric
    from per_user pu
    left join public.player_ratings pr
      on pr.club_id = v_club
     and pr.user_id = pu.user_id
     and pr.metric = case pu.round_kind
       when 'screen' then 'handicap_screen'::public.rating_metric
       else 'handicap_field'::public.rating_metric
     end
    -- TODO(T-046): handicap_snapshots.event_id 기준으로 교체
  ),
  scored as (
    select
      r.user_id,
      coalesce(nullif(cm.display_name, ''), p.nickname, '—') as name,
      r.gross,
      r.handicap,
      r.handicap_metric,
      (r.gross - round(r.handicap))::int as net
    from rated r
    join public.profiles p on p.id = r.user_id
    left join public.club_members cm
      on cm.club_id = v_club and cm.user_id = r.user_id
  ),
  ordered as (
    select
      s.*,
      row_number() over (
        order by
          case when v_mode = 'gross' then s.gross else s.net end,
          s.gross,
          s.user_id
      ) as ord
    from scored s
  ),
  ranked as (
    select
      o.*,
      dense_rank() over (
        order by
          case when v_mode = 'gross' then o.gross else o.net end,
          o.gross
      ) as rank
    from ordered o
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'rank', r.rank,
        'user_id', r.user_id,
        'name', r.name,
        'gross', r.gross,
        'handicap', r.handicap,
        'handicap_metric', r.handicap_metric,
        'net', r.net
      )
      order by r.rank, r.gross, r.user_id
    ),
    '[]'::jsonb
  )
  into v_rows
  from ranked r;

  return v_rows;
end;
$$;

revoke all on function public.get_tournament_standings(uuid, text) from public, anon, authenticated;
grant execute on function public.get_tournament_standings(uuid, text) to authenticated;
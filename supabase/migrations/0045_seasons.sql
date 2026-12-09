-- T-037: create_season · close_season · close_due_seasons · closed season leaderboard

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
               order by pr.value desc, pr.games desc, pr.user_id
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
                   pr.value desc, pr.games desc, pr.user_id
        ) as sort_rank
      from public.player_ratings pr
      join public.profiles p on p.id = pr.user_id
      join public.club_members cm
        on cm.club_id = pr.club_id and cm.user_id = pr.user_id and cm.status = 'active'
      where pr.club_id = p_club_id
        and pr.metric = p_metric
      order by case when pr.provisional then 1 else 0 end,
               pr.value desc, pr.games desc, pr.user_id
      limit greatest(1, least(coalesce(p_limit, 50), 200))
      offset greatest(0, coalesce(p_offset, 0))
    ) x
  ), '[]'::jsonb);
end;
$$;

create or replace function public.create_season(
  p_club_id uuid,
  p_name text default null,
  p_starts_on date default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_months int;
  v_start date;
  v_end date;
  v_name text;
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'UNAUTHORIZED' using errcode = 'P0001';
  end if;
  if p_club_id is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  select cs.season_months into v_months
  from public.club_settings cs
  where cs.club_id = p_club_id;
  if v_months is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  v_months := greatest(1, least(coalesce(v_months, 6), 24));

  v_start := coalesce(p_starts_on, current_date);
  v_end := (v_start + make_interval(months => v_months))::date - 1;

  if exists (
    select 1 from public.seasons s
    where s.club_id = p_club_id
      and s.closed_at is null
      and daterange(s.starts_on, s.ends_on, '[]') && daterange(v_start, v_end, '[]')
  ) then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  v_name := nullif(trim(coalesce(p_name, '')), '');
  if v_name is null then
    v_name := to_char(v_start, 'YYYY') || ' 시즌';
  end if;

  insert into public.seasons (club_id, name, starts_on, ends_on)
  values (p_club_id, v_name, v_start, v_end)
  returning id into v_id;

  insert into public.audit_logs (club_id, actor_id, action, target, after)
  values (
    p_club_id,
    v_uid,
    'season.create',
    jsonb_build_object('season_id', v_id),
    jsonb_build_object('name', v_name, 'starts_on', v_start, 'ends_on', v_end)
  );

  return v_id;
end;
$$;

create or replace function public.close_season(p_season_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_season public.seasons%rowtype;
  v_standings jsonb;
  v_champion uuid;
  v_badge jsonb;
begin
  if v_uid is null then
    raise exception 'UNAUTHORIZED' using errcode = 'P0001';
  end if;
  if p_season_id is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select * into v_season from public.seasons where id = p_season_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(v_season.club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_season.closed_at is not null then
    return jsonb_build_object(
      'status', 'already_closed',
      'season_id', v_season.id,
      'final_standings', v_season.final_standings
    );
  end if;

  v_standings := public._snapshot_leaderboard(v_season.club_id, 'elo', 200, 0);
  select (e.value->'user'->>'id')::uuid into v_champion
  from jsonb_array_elements(v_standings) with ordinality as e(value, ord)
  order by e.ord
  limit 1;

  v_badge := case when v_champion is not null then
    jsonb_build_object(
      'code', 'season_champion',
      'user_id', v_champion,
      'season_id', v_season.id
    )
  else null end;

  update public.seasons
  set closed_at = now(),
      final_standings = jsonb_build_object(
        'standings', v_standings,
        'badge', v_badge,
        'closed_at', now()
      )
  where id = v_season.id
  returning final_standings into v_standings;

  insert into public.audit_logs (club_id, actor_id, action, target, after)
  values (
    v_season.club_id,
    v_uid,
    'season.close',
    jsonb_build_object('season_id', v_season.id),
    v_standings
  );

  return jsonb_build_object(
    'status', 'closed',
    'season_id', v_season.id,
    'final_standings', v_standings
  );
end;
$$;

create or replace function public.close_due_seasons()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count int := 0;
  r record;
  v_standings jsonb;
  v_champion uuid;
  v_badge jsonb;
begin
  for r in
    select s.*
    from public.seasons s
    where s.closed_at is null
      and s.ends_on < current_date
    for update skip locked
  loop
    v_standings := public._snapshot_leaderboard(r.club_id, 'elo', 200, 0);
    select (e.value->'user'->>'id')::uuid into v_champion
    from jsonb_array_elements(v_standings) with ordinality as e(value, ord)
    order by e.ord
    limit 1;

    v_badge := case when v_champion is not null then
      jsonb_build_object(
        'code', 'season_champion',
        'user_id', v_champion,
        'season_id', r.id
      )
    else null end;

    update public.seasons
    set closed_at = now(),
        final_standings = jsonb_build_object(
          'standings', v_standings,
          'badge', v_badge,
          'closed_at', now()
        )
    where id = r.id;

    insert into public.audit_logs (club_id, actor_id, action, target, after)
    values (
      r.club_id,
      null,
      'season.auto_close',
      jsonb_build_object('season_id', r.id),
      jsonb_build_object('badge', v_badge)
    );

    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

create or replace function public.get_leaderboard(
  p_club_id uuid,
  p_metric public.rating_metric default 'elo',
  p_season_id uuid default null,
  p_limit int default 50,
  p_offset int default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_closed timestamptz;
  v_final jsonb;
  v_slice jsonb;
begin
  if v_uid is null then
    raise exception 'UNAUTHORIZED' using errcode = 'P0001';
  end if;
  if p_club_id is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if not public.is_club_member(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  if p_season_id is not null then
    select s.closed_at, s.final_standings into v_closed, v_final
    from public.seasons s
    where s.id = p_season_id and s.club_id = p_club_id;
    if not found then
      raise exception 'NOT_FOUND' using errcode = 'P0001';
    end if;
    if v_closed is not null then
      v_slice := coalesce(v_final->'standings', '[]'::jsonb);
      return coalesce((
        select jsonb_agg(e.value order by ord)
        from jsonb_array_elements(v_slice) with ordinality as e(value, ord)
        where e.ord > greatest(0, coalesce(p_offset, 0))
          and e.ord <= greatest(0, coalesce(p_offset, 0))
            + greatest(1, least(coalesce(p_limit, 50), 200))
      ), '[]'::jsonb);
    end if;
  end if;

  return public._snapshot_leaderboard(p_club_id, p_metric, p_limit, p_offset);
end;
$$;

revoke all on function public._snapshot_leaderboard(uuid, public.rating_metric, int, int)
  from public, anon, authenticated;
revoke all on function public.create_season(uuid, text, date) from public, anon, authenticated;
revoke all on function public.close_season(uuid) from public, anon, authenticated;
revoke all on function public.close_due_seasons() from public, anon, authenticated;
revoke all on function public.get_leaderboard(uuid, public.rating_metric, uuid, int, int)
  from public, anon, authenticated;

grant execute on function public.create_season(uuid, text, date) to authenticated;
grant execute on function public.close_season(uuid) to authenticated;
grant execute on function public.get_leaderboard(uuid, public.rating_metric, uuid, int, int)
  to authenticated;
grant execute on function public.close_due_seasons() to service_role;

do $cron$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    begin
      perform cron.unschedule(j.jobid)
      from cron.job j
      where j.jobname = 'close-due-seasons-daily';
    exception
      when others then
        null;
    end;
    -- 04:00 KST ≈ 19:00 UTC
    perform cron.schedule(
      'close-due-seasons-daily',
      '5 19 * * *',
      $job$select public.close_due_seasons()$job$
    );
  end if;
exception
  when others then
    null;
end;
$cron$;

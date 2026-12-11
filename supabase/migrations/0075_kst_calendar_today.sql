-- create_season 기본 시작일 등 '오늘' 달력 날짜를 Asia/Seoul 기준으로 통일
-- (#106: current_date=UTC → 자정~09시 KST에 create_club 임기 starts_on과 하루 어긋남)
-- 테스트 시각 주입: select set_config('clubuptree.freeze_now', '<timestamptz ISO>', true);

create or replace function public._today_kst()
returns date
language sql
stable
set search_path = public
as $$
  select (
    coalesce(
      nullif(current_setting('clubuptree.freeze_now', true), '')::timestamptz,
      now()
    ) at time zone 'Asia/Seoul'
  )::date;
$$;

revoke all on function public._today_kst() from public, anon, authenticated;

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

  -- 기본 시작일 = 서울 달력 오늘 (create_club 임기 starts_on과 동일)
  v_start := coalesce(p_starts_on, public._today_kst());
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
      and s.ends_on < public._today_kst()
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

-- create_club 임기 기본 starts_on도 같은 _today_kst (이미 KST였음; freeze 주입·표현 통일)
create or replace function public.create_club(
  p_name text,
  p_sport public.sport_code,
  p_region text default null,
  p_country char(2) default 'KR',
  p_template text default 'event_first',
  p_setup jsonb default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_club_id uuid;
  v_template text := coalesce(nullif(p_template, ''), 'event_first');
  v_operation_mode text := coalesce(p_setup->>'operation_mode', 'invite');
  v_readonly_share text := coalesce(p_setup->>'readonly_share', 'none');
  v_today date := public._today_kst();
  v_term_name text := coalesce(
    nullif(p_setup->>'term_name', ''),
    to_char(v_today, 'YYYY') || '년 운영진'
  );
  v_term_starts date := coalesce(
    (p_setup->>'term_starts_on')::date,
    v_today
  );
  v_term_id uuid;
  v_owner_title_id uuid;
  v_title record;
  v_titles jsonb := coalesce(p_setup->'titles', '[]'::jsonb);
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if char_length(p_name) < 2 or char_length(p_name) > 30 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if v_template not in ('event_first', 'ranking_first', 'community_first') then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if v_operation_mode not in ('invite', 'roster') then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if v_readonly_share not in ('none', 'cards', 'link') then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  insert into public.clubs (name, sport, region, country, created_by)
  values (p_name, p_sport, p_region, coalesce(p_country, 'KR'), v_uid)
  returning id into v_club_id;

  insert into public.club_settings (club_id, operation_mode, readonly_share)
  values (v_club_id, v_operation_mode, v_readonly_share);

  insert into public.club_members (club_id, user_id, role, status)
  values (v_club_id, v_uid, 'owner', 'active');

  insert into public.home_layouts (club_id, status, blocks, template, published_by, published_at)
  values (
    v_club_id,
    'published',
    public.default_home_blocks(v_template),
    v_template,
    v_uid,
    now()
  );

  -- Free 5GB
  insert into public.storage_usage (club_id, quota_bytes)
  values (v_club_id, 5368709120);

  if jsonb_array_length(v_titles) = 0 then
    v_titles := '[
      {"name":"회장","role":"owner","is_owner":true,"sort_order":0},
      {"name":"총무","role":"admin","is_owner":false,"sort_order":1},
      {"name":"경기이사","role":"admin","is_owner":false,"sort_order":2}
    ]'::jsonb;
  end if;

  for v_title in
    select * from jsonb_to_recordset(v_titles) as x(
      name text, role text, is_owner boolean, sort_order int
    )
  loop
    insert into public.club_titles (club_id, name, role, is_owner, sort_order)
    values (
      v_club_id,
      v_title.name,
      v_title.role::public.club_role,
      coalesce(v_title.is_owner, v_title.role = 'owner'),
      coalesce(v_title.sort_order, 0)
    );
  end loop;

  select id into v_owner_title_id
  from public.club_titles
  where club_id = v_club_id and is_owner
  limit 1;

  if v_owner_title_id is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  insert into public.club_terms (club_id, name, starts_on, status)
  values (v_club_id, v_term_name, v_term_starts, 'active')
  returning id into v_term_id;

  insert into public.term_officers (term_id, user_id, title_id, title, role)
  values (
    v_term_id,
    v_uid,
    v_owner_title_id,
    (select name from public.club_titles where id = v_owner_title_id),
    'owner'
  );

  insert into public.audit_logs (club_id, actor_id, action, target, after)
  values (
    v_club_id,
    v_uid,
    'club.create',
    v_club_id::text,
    jsonb_build_object(
      'operation_mode', v_operation_mode,
      'template', v_template,
      'term_name', v_term_name
    )
  );

  return v_club_id;
end;
$$;

revoke all on function public.create_season(uuid, text, date) from public, anon, authenticated;
revoke all on function public.close_due_seasons() from public, anon, authenticated;
revoke all on function public.create_club(text, public.sport_code, text, char, text, jsonb)
  from public, anon, authenticated;

grant execute on function public.create_season(uuid, text, date) to authenticated;
grant execute on function public.close_due_seasons() to service_role;
grant execute on function public.create_club(text, public.sport_code, text, char, text, jsonb)
  to authenticated;

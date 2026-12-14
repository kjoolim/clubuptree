-- T-091: analytics_events · 주간 KPI 집계 (PRD §9, 09_PILOT §8.1, 04 analytics_events)
-- 원문 이벤트는 P6(클라이언트 열람·쓰기 정책 없음). 클럽 운영진은 주간 집계만 조회.
-- 집계·이벤트 ingest·cron 은 service_role. 설정·만족도·집계 조회는 운영진 RPC.

-- ══════════════════════════════════════════════════════════════
-- 1. analytics_events (04_DATA_MODEL)
-- ══════════════════════════════════════════════════════════════

create table public.analytics_events (
  id bigserial primary key,
  user_id uuid references public.profiles on delete set null,
  club_id uuid references public.clubs on delete cascade,
  name text not null check (char_length(name) between 1 and 64),
  props jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint analytics_events_props_object check (jsonb_typeof(props) = 'object'),
  constraint analytics_events_props_size check (pg_column_size(props) <= 4096)
);

create index analytics_events_club_created_idx
  on public.analytics_events (club_id, created_at desc);
create index analytics_events_club_name_created_idx
  on public.analytics_events (club_id, name, created_at desc);

comment on table public.analytics_events is
  '제품 이벤트 로그 (T-091). 개별 사용자 행동 열람 금지 — 주간 집계만 노출';

alter table public.analytics_events enable row level security;
-- P6: select/insert/update/delete 정책 없음

revoke all on table public.analytics_events from public, anon, authenticated;
grant all on table public.analytics_events to service_role;
grant usage, select on sequence public.analytics_events_id_seq to service_role;

-- ══════════════════════════════════════════════════════════════
-- 2. club_analytics_settings (단톡 인원 등 파일럿 입력)
-- ══════════════════════════════════════════════════════════════

create table public.club_analytics_settings (
  club_id uuid primary key references public.clubs on delete cascade,
  chat_roster_size int not null default 0 check (chat_roster_size >= 0),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles on delete set null
);

comment on table public.club_analytics_settings is
  '파일럿 KPI 입력값(단톡방 인원). 운영진만 읽기·RPC 쓰기';

alter table public.club_analytics_settings enable row level security;

create policy club_analytics_settings_select_admin on public.club_analytics_settings
  for select to authenticated
  using (public.is_club_admin(club_id));

revoke all on table public.club_analytics_settings from public, anon, authenticated;
grant select on table public.club_analytics_settings to authenticated;
grant all on table public.club_analytics_settings to service_role;

-- ══════════════════════════════════════════════════════════════
-- 3. analytics_weekly_kpis (클럽·주 단위 무기명 집계)
-- ══════════════════════════════════════════════════════════════

create table public.analytics_weekly_kpis (
  club_id uuid not null references public.clubs on delete cascade,
  week_start date not null,
  active_members int not null default 0 check (active_members >= 0),
  chat_roster_size int not null default 0 check (chat_roster_size >= 0),
  rsvp_responded int not null default 0 check (rsvp_responded >= 0),
  rsvp_eligible int not null default 0 check (rsvp_eligible >= 0),
  events_created int not null default 0 check (events_created >= 0),
  notices_created int not null default 0 check (notices_created >= 0),
  matches_entered int not null default 0 check (matches_entered >= 0),
  matches_confirmed int not null default 0 check (matches_confirmed >= 0),
  weekly_active_users int not null default 0 check (weekly_active_users >= 0),
  satisfaction_positive int check (satisfaction_positive is null or satisfaction_positive >= 0),
  satisfaction_total int check (
    satisfaction_total is null
    or (satisfaction_total >= 0 and satisfaction_positive is not null
        and satisfaction_positive <= satisfaction_total)
  ),
  computed_at timestamptz not null default now(),
  primary key (club_id, week_start),
  constraint analytics_weekly_kpis_monday check (
    extract(isodow from week_start)::int = 1
  )
);

create index analytics_weekly_kpis_week_idx
  on public.analytics_weekly_kpis (week_start desc);

comment on table public.analytics_weekly_kpis is
  '클럽 주간 KPI 카운트(무기명). PRD §9 비율은 get_club_weekly_kpis에서 계산';

alter table public.analytics_weekly_kpis enable row level security;

create policy analytics_weekly_kpis_select_admin on public.analytics_weekly_kpis
  for select to authenticated
  using (public.is_club_admin(club_id));
-- insert/update/delete 정책 없음 (집계·만족도 RPC / service_role)

revoke all on table public.analytics_weekly_kpis from public, anon, authenticated;
grant select on table public.analytics_weekly_kpis to authenticated;
grant all on table public.analytics_weekly_kpis to service_role;

-- ══════════════════════════════════════════════════════════════
-- 4. 헬퍼: UTC 월요일 week_start, 비율 (packages/core analytics/kpi 와 동일)
-- ══════════════════════════════════════════════════════════════

create or replace function public.analytics_week_start(p_at timestamptz)
returns date
language sql
immutable
set search_path = public
as $$
  select ((p_at at time zone 'utc')::date
    - ((extract(isodow from (p_at at time zone 'utc')::date)::int) - 1));
$$;

revoke all on function public.analytics_week_start(timestamptz) from public, anon, authenticated;
grant execute on function public.analytics_week_start(timestamptz) to authenticated, service_role;

create or replace function public.analytics_safe_rate(p_num numeric, p_den numeric)
returns numeric
language sql
immutable
set search_path = public
as $$
  select case
    when p_den is null or p_den <= 0 or p_num is null then null
    else greatest(0::numeric, least(p_num, p_den)) / p_den
  end;
$$;

revoke all on function public.analytics_safe_rate(numeric, numeric) from public, anon, authenticated;
grant execute on function public.analytics_safe_rate(numeric, numeric) to authenticated, service_role;

create or replace function public.analytics_kpi_targets()
returns jsonb
language sql
immutable
set search_path = public
as $$
  select jsonb_build_object(
    'join_rate', 0.7,
    'rsvp_rate', 0.6,
    'admin_weekly_usage', 1,
    'confirm_rate', 0.8,
    'wau_rate', 0.5,
    'admin_satisfaction', 0.5
  );
$$;

revoke all on function public.analytics_kpi_targets() from public, anon, authenticated;
grant execute on function public.analytics_kpi_targets() to authenticated, service_role;

-- ══════════════════════════════════════════════════════════════
-- 5. 이벤트 ingest (service_role — Edge/워커 전용)
-- ══════════════════════════════════════════════════════════════

create or replace function public.ingest_analytics_event(
  p_name text,
  p_club_id uuid,
  p_user_id uuid,
  p_props jsonb default '{}'::jsonb,
  p_created_at timestamptz default now()
)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id bigint;
  v_allowed text[] := array[
    'session_start',
    'event_created',
    'notice_created',
    'rsvp_submitted',
    'match_entered',
    'match_confirmed',
    'member_joined',
    'push_opt_out'
  ];
begin
  if p_name is null or not (p_name = any (v_allowed)) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if p_club_id is null or not exists (select 1 from public.clubs where id = p_club_id) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if p_props is null or jsonb_typeof(p_props) <> 'object' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if pg_column_size(coalesce(p_props, '{}'::jsonb)) > 4096 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if p_user_id is not null and not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  insert into public.analytics_events (user_id, club_id, name, props, created_at)
  values (
    p_user_id,
    p_club_id,
    p_name,
    coalesce(p_props, '{}'::jsonb),
    coalesce(p_created_at, now())
  )
  returning id into v_id;

  return v_id;
end;
$$;

comment on function public.ingest_analytics_event(text, uuid, uuid, jsonb, timestamptz) is
  'analytics_events insert (T-091). service_role 전용';

revoke all on function public.ingest_analytics_event(text, uuid, uuid, jsonb, timestamptz)
  from public, anon, authenticated;
grant execute on function public.ingest_analytics_event(text, uuid, uuid, jsonb, timestamptz)
  to service_role;

-- ══════════════════════════════════════════════════════════════
-- 6. 운영진: 단톡 인원 · 주간 만족도
-- ══════════════════════════════════════════════════════════════

create or replace function public.set_club_analytics_settings(
  p_club_id uuid,
  p_chat_roster_size int
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not public.is_club_admin(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_chat_roster_size is null or p_chat_roster_size < 0 or p_chat_roster_size > 100000 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  insert into public.club_analytics_settings (club_id, chat_roster_size, updated_at, updated_by)
  values (p_club_id, p_chat_roster_size, now(), v_uid)
  on conflict (club_id) do update set
    chat_roster_size = excluded.chat_roster_size,
    updated_at = now(),
    updated_by = excluded.updated_by;

  return jsonb_build_object(
    'club_id', p_club_id,
    'chat_roster_size', p_chat_roster_size
  );
end;
$$;

create or replace function public.set_weekly_satisfaction(
  p_club_id uuid,
  p_week_start date,
  p_positive int,
  p_total int
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.is_club_admin(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_week_start is null or extract(isodow from p_week_start)::int <> 1 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if p_total is null or p_total < 0 or p_positive is null or p_positive < 0
     or p_positive > p_total then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  insert into public.analytics_weekly_kpis (
    club_id, week_start, satisfaction_positive, satisfaction_total, computed_at
  )
  values (p_club_id, p_week_start, p_positive, p_total, now())
  on conflict (club_id, week_start) do update set
    satisfaction_positive = excluded.satisfaction_positive,
    satisfaction_total = excluded.satisfaction_total,
    computed_at = now();

  return jsonb_build_object(
    'club_id', p_club_id,
    'week_start', p_week_start,
    'satisfaction_positive', p_positive,
    'satisfaction_total', p_total
  );
end;
$$;

revoke all on function public.set_club_analytics_settings(uuid, int) from public, anon, authenticated;
revoke all on function public.set_weekly_satisfaction(uuid, date, int, int) from public, anon, authenticated;
grant execute on function public.set_club_analytics_settings(uuid, int) to authenticated;
grant execute on function public.set_weekly_satisfaction(uuid, date, int, int) to authenticated;

-- ══════════════════════════════════════════════════════════════
-- 7. 주간 집계 (service_role + cron)
-- ══════════════════════════════════════════════════════════════

create or replace function public.aggregate_club_weekly_kpis(
  p_club_id uuid,
  p_week_start date
)
returns public.analytics_weekly_kpis
language plpgsql
security definer
set search_path = public
as $$
declare
  v_start timestamptz;
  v_end timestamptz;
  v_row public.analytics_weekly_kpis;
  v_sat_pos int;
  v_sat_tot int;
  v_active int;
  v_roster int;
  v_rsvp_resp int;
  v_rsvp_elig int;
  v_events int;
  v_notices int;
  v_entered int;
  v_confirmed int;
  v_wau int;
begin
  if p_club_id is null or p_week_start is null
     or extract(isodow from p_week_start)::int <> 1 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  v_start := p_week_start::timestamp at time zone 'utc';
  v_end := (p_week_start + 7)::timestamp at time zone 'utc';

  select satisfaction_positive, satisfaction_total
    into v_sat_pos, v_sat_tot
  from public.analytics_weekly_kpis
  where club_id = p_club_id and week_start = p_week_start;

  select count(*)::int into v_active
  from public.club_members
  where club_id = p_club_id and status = 'active';

  select coalesce(
    (select chat_roster_size from public.club_analytics_settings where club_id = p_club_id),
    0
  ) into v_roster;

  select
    coalesce(sum(resp), 0)::int,
    coalesce(sum(elig), 0)::int
  into v_rsvp_resp, v_rsvp_elig
  from (
    select
      (select count(*)::int from public.event_rsvps r where r.event_id = e.id) as resp,
      v_active as elig
    from public.events e
    where e.club_id = p_club_id
      and e.starts_at >= v_start
      and e.starts_at < v_end
      and e.cancelled_at is null
  ) s;

  select count(*)::int into v_events
  from public.events e
  where e.club_id = p_club_id
    and e.created_at >= v_start
    and e.created_at < v_end;

  select count(*)::int into v_notices
  from public.notices n
  where n.club_id = p_club_id
    and n.created_at >= v_start
    and n.created_at < v_end;

  select count(*)::int into v_entered
  from public.matches m
  where m.club_id = p_club_id
    and m.created_at >= v_start
    and m.created_at < v_end
    and m.status is distinct from 'void';

  select count(*)::int into v_confirmed
  from public.matches m
  where m.club_id = p_club_id
    and m.status = 'confirmed'
    and m.confirmed_at is not null
    and m.confirmed_at >= v_start
    and m.confirmed_at < v_end;

  -- WAU: 주간 활동 고유 회원 (이벤트 로그 ∪ RSVP ∪ 출석 ∪ 경기 참가/입력)
  with actors as (
    select ae.user_id as uid
    from public.analytics_events ae
    where ae.club_id = p_club_id
      and ae.created_at >= v_start
      and ae.created_at < v_end
      and ae.user_id is not null
    union
    select r.user_id
    from public.event_rsvps r
    join public.events e on e.id = r.event_id
    where e.club_id = p_club_id
      and r.responded_at >= v_start
      and r.responded_at < v_end
    union
    select a.user_id
    from public.attendance a
    join public.events e on e.id = a.event_id
    where e.club_id = p_club_id
      and a.checked_at >= v_start
      and a.checked_at < v_end
    union
    select m.entered_by
    from public.matches m
    where m.club_id = p_club_id
      and m.created_at >= v_start
      and m.created_at < v_end
    union
    select mp.user_id
    from public.match_participants mp
    join public.matches m on m.id = mp.match_id
    where m.club_id = p_club_id
      and m.created_at >= v_start
      and m.created_at < v_end
  )
  select count(*)::int into v_wau from actors;

  insert into public.analytics_weekly_kpis as w (
    club_id, week_start,
    active_members, chat_roster_size,
    rsvp_responded, rsvp_eligible,
    events_created, notices_created,
    matches_entered, matches_confirmed,
    weekly_active_users,
    satisfaction_positive, satisfaction_total,
    computed_at
  )
  values (
    p_club_id, p_week_start,
    v_active, v_roster,
    v_rsvp_resp, v_rsvp_elig,
    v_events, v_notices,
    v_entered, v_confirmed,
    v_wau,
    v_sat_pos, v_sat_tot,
    now()
  )
  on conflict (club_id, week_start) do update set
    active_members = excluded.active_members,
    chat_roster_size = excluded.chat_roster_size,
    rsvp_responded = excluded.rsvp_responded,
    rsvp_eligible = excluded.rsvp_eligible,
    events_created = excluded.events_created,
    notices_created = excluded.notices_created,
    matches_entered = excluded.matches_entered,
    matches_confirmed = excluded.matches_confirmed,
    weekly_active_users = excluded.weekly_active_users,
    -- 만족도는 운영진 입력을 보존 (집계가 덮어쓰지 않음)
    satisfaction_positive = w.satisfaction_positive,
    satisfaction_total = w.satisfaction_total,
    computed_at = now()
  returning * into v_row;

  return v_row;
end;
$$;

create or replace function public.aggregate_weekly_kpis(
  p_week_start date default null
)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_week date;
  v_club uuid;
  v_count int := 0;
begin
  v_week := coalesce(
    p_week_start,
    public.analytics_week_start(now()) - 7
  );
  if extract(isodow from v_week)::int <> 1 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  for v_club in select id from public.clubs loop
    perform public.aggregate_club_weekly_kpis(v_club, v_week);
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

comment on function public.aggregate_weekly_kpis(date) is
  '전 클럽 주간 KPI 집계 (T-091). 기본=직전 UTC 월요일 주. service_role·cron';

revoke all on function public.aggregate_club_weekly_kpis(uuid, date)
  from public, anon, authenticated;
revoke all on function public.aggregate_weekly_kpis(date)
  from public, anon, authenticated;
grant execute on function public.aggregate_club_weekly_kpis(uuid, date) to service_role;
grant execute on function public.aggregate_weekly_kpis(date) to service_role;

do $cron$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    begin
      perform cron.unschedule(j.jobid)
      from cron.job j
      where j.jobname = 'aggregate-weekly-kpis-monday';
    exception
      when others then null;
    end;
    -- 매주 월요일 00:10 UTC — 직전 주 집계
    perform cron.schedule(
      'aggregate-weekly-kpis-monday',
      '10 0 * * 1',
      $job$select public.aggregate_weekly_kpis()$job$
    );
  end if;
exception
  when others then null;
end;
$cron$;

-- ══════════════════════════════════════════════════════════════
-- 8. 운영진 조회 (무기명 집계 + 비율)
-- ══════════════════════════════════════════════════════════════

create or replace function public.get_club_weekly_kpis(
  p_club_id uuid,
  p_from date default null,
  p_to date default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_from date;
  v_to date;
  v_targets jsonb := public.analytics_kpi_targets();
  v_weeks jsonb := '[]'::jsonb;
  r public.analytics_weekly_kpis;
  v_join numeric;
  v_rsvp numeric;
  v_confirm numeric;
  v_wau numeric;
  v_sat numeric;
  v_usage int;
  v_met int;
  v_measurable int;
  v_metrics jsonb;
  v_item jsonb;
begin
  if auth.uid() is null or not public.is_club_admin(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  v_to := coalesce(p_to, public.analytics_week_start(now()));
  v_from := coalesce(p_from, v_to - 28);
  if extract(isodow from v_from)::int <> 1 or extract(isodow from v_to)::int <> 1 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if v_from > v_to then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  for r in
    select *
    from public.analytics_weekly_kpis w
    where w.club_id = p_club_id
      and w.week_start >= v_from
      and w.week_start <= v_to
    order by w.week_start desc
  loop
    v_join := public.analytics_safe_rate(r.active_members, r.chat_roster_size);
    v_rsvp := public.analytics_safe_rate(r.rsvp_responded, r.rsvp_eligible);
    v_confirm := public.analytics_safe_rate(r.matches_confirmed, r.matches_entered);
    v_wau := public.analytics_safe_rate(r.weekly_active_users, r.active_members);
    v_sat := public.analytics_safe_rate(r.satisfaction_positive, r.satisfaction_total);
    v_usage := r.events_created + r.notices_created;

    v_met := 0;
    v_measurable := 0;

    if v_join is not null then
      v_measurable := v_measurable + 1;
      if v_join >= (v_targets->>'join_rate')::numeric then v_met := v_met + 1; end if;
    end if;
    if v_rsvp is not null then
      v_measurable := v_measurable + 1;
      if v_rsvp >= (v_targets->>'rsvp_rate')::numeric then v_met := v_met + 1; end if;
    end if;
    v_measurable := v_measurable + 1;
    if v_usage >= (v_targets->>'admin_weekly_usage')::numeric then v_met := v_met + 1; end if;
    if v_confirm is not null then
      v_measurable := v_measurable + 1;
      if v_confirm >= (v_targets->>'confirm_rate')::numeric then v_met := v_met + 1; end if;
    end if;
    if v_wau is not null then
      v_measurable := v_measurable + 1;
      if v_wau >= (v_targets->>'wau_rate')::numeric then v_met := v_met + 1; end if;
    end if;
    if v_sat is not null then
      v_measurable := v_measurable + 1;
      if v_sat >= (v_targets->>'admin_satisfaction')::numeric then v_met := v_met + 1; end if;
    end if;

    v_metrics := jsonb_build_object(
      'join_rate', jsonb_build_object(
        'value', v_join, 'target', (v_targets->>'join_rate')::numeric,
        'met', case when v_join is null then null else v_join >= (v_targets->>'join_rate')::numeric end,
        'numerator', r.active_members, 'denominator', r.chat_roster_size
      ),
      'rsvp_rate', jsonb_build_object(
        'value', v_rsvp, 'target', (v_targets->>'rsvp_rate')::numeric,
        'met', case when v_rsvp is null then null else v_rsvp >= (v_targets->>'rsvp_rate')::numeric end,
        'numerator', r.rsvp_responded, 'denominator', r.rsvp_eligible
      ),
      'admin_weekly_usage', jsonb_build_object(
        'value', v_usage, 'target', (v_targets->>'admin_weekly_usage')::numeric,
        'met', v_usage >= (v_targets->>'admin_weekly_usage')::numeric,
        'events_created', r.events_created, 'notices_created', r.notices_created
      ),
      'confirm_rate', jsonb_build_object(
        'value', v_confirm, 'target', (v_targets->>'confirm_rate')::numeric,
        'met', case when v_confirm is null then null else v_confirm >= (v_targets->>'confirm_rate')::numeric end,
        'numerator', r.matches_confirmed, 'denominator', r.matches_entered
      ),
      'wau_rate', jsonb_build_object(
        'value', v_wau, 'target', (v_targets->>'wau_rate')::numeric,
        'met', case when v_wau is null then null else v_wau >= (v_targets->>'wau_rate')::numeric end,
        'numerator', r.weekly_active_users, 'denominator', r.active_members
      ),
      'admin_satisfaction', jsonb_build_object(
        'value', v_sat, 'target', (v_targets->>'admin_satisfaction')::numeric,
        'met', case when v_sat is null then null else v_sat >= (v_targets->>'admin_satisfaction')::numeric end,
        'numerator', r.satisfaction_positive, 'denominator', r.satisfaction_total
      )
    );

    v_item := jsonb_build_object(
      'week_start', r.week_start,
      'week_end', r.week_start + 7,
      'counts', jsonb_build_object(
        'active_members', r.active_members,
        'chat_roster_size', r.chat_roster_size,
        'rsvp_responded', r.rsvp_responded,
        'rsvp_eligible', r.rsvp_eligible,
        'events_created', r.events_created,
        'notices_created', r.notices_created,
        'matches_entered', r.matches_entered,
        'matches_confirmed', r.matches_confirmed,
        'weekly_active_users', r.weekly_active_users,
        'satisfaction_positive', r.satisfaction_positive,
        'satisfaction_total', r.satisfaction_total
      ),
      'metrics', v_metrics,
      'met_count', v_met,
      'measurable_count', v_measurable,
      'launch_ready', v_met >= 4,
      'computed_at', r.computed_at
    );
    v_weeks := v_weeks || jsonb_build_array(v_item);
  end loop;

  return jsonb_build_object(
    'club_id', p_club_id,
    'from', v_from,
    'to', v_to,
    'targets', v_targets,
    'weeks', v_weeks
  );
end;
$$;

revoke all on function public.get_club_weekly_kpis(uuid, date, date)
  from public, anon, authenticated;
grant execute on function public.get_club_weekly_kpis(uuid, date, date) to authenticated;

-- ══════════════════════════════════════════════════════════════
-- 9. 명부 병합 대상에 analytics_events.user_id
-- ══════════════════════════════════════════════════════════════

create or replace function public.merge_member_reference_targets()
returns table(table_name text, column_name text)
language sql
immutable
set search_path = public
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
    ('golf_scores', 'user_id'),
    ('saved_group_constraints', 'created_by'),
    ('handicap_policies', 'updated_by'),
    ('member_fixed_handicaps', 'user_id'),
    ('member_fixed_handicaps', 'set_by'),
    ('handicap_snapshots', 'user_id'),
    ('handicap_snapshots', 'overridden_by'),
    ('award_grants', 'user_id'),
    ('award_grants', 'granted_by'),
    ('event_series', 'created_by'),
    ('golf_venues', 'created_by'),
    ('golf_venue_courses', 'created_by'),
    ('golf_course_suggestions', 'created_by'),
    ('account_deletions', 'user_id'),
    ('account_export_events', 'user_id'),
    ('member_grades', 'user_id'),
    ('member_grades', 'updated_by'),
    ('play_sessions', 'opened_by'),
    ('session_players', 'user_id'),
    ('session_players', 'checked_in_by'),
    ('session_queue', 'created_by'),
    ('session_games', 'updated_by'),
    ('session_games', 'pending_format_by'),
    ('session_game_edits', 'edited_by'),
    ('xp_events', 'user_id'),
    ('user_badges', 'user_id'),
    ('local_rules', 'updated_by'),
    ('local_rule_history', 'changed_by'),
    ('local_rule_acks', 'user_id'),
    ('bylaw_versions', 'created_by'),
    ('bylaw_ballots', 'user_id'),
    ('bylaw_consents', 'user_id'),
    ('albums', 'created_by'),
    ('media', 'uploader_id'),
    ('upload_reservations', 'user_id'),
    ('user_upload_daily', 'user_id'),
    ('media_reports', 'reporter'),
    ('media_edge_idempotency', 'user_id'),
    -- T-091
    ('analytics_events', 'user_id'),
    ('club_analytics_settings', 'updated_by')
$$;

-- T-091: analytics_events P6 · 주간 KPI 집계 · 운영진 전용 조회 (PRD §9)
begin;
create extension if not exists pgtap with schema extensions;
select plan(28);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('a1111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ka@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('b2222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','kb@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('c3333333-3333-4333-8333-333333333333','00000000-0000-0000-0000-000000000000','authenticated','authenticated','kc@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());
insert into public.profiles(id, nickname) values
 ('a1111111-1111-4111-8111-111111111111','운영'),
 ('b2222222-2222-4222-8222-222222222222','회원'),
 ('c3333333-3333-4333-8333-333333333333','다른');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.create_club('지표골프', 'golf', '서울', 'KR', 'event_first', null);
reset role;
create temporary table tmp_g as select id as club from public.clubs where name = '지표골프';
grant select on tmp_g to authenticated, service_role;

insert into public.club_members(club_id, user_id, role, status)
select club, 'b2222222-2222-4222-8222-222222222222', 'member', 'active' from tmp_g;

select test_as_user('c3333333-3333-4333-8333-333333333333');
select public.create_club('지표족구', 'jokgu', null, 'KR', 'ranking_first', null);
reset role;
create temporary table tmp_j as select id as club from public.clubs where name = '지표족구';
grant select on tmp_j to authenticated, service_role;

-- ── 권한: ingest / aggregate 는 service_role만
select ok(
  not has_function_privilege('authenticated', 'public.ingest_analytics_event(text,uuid,uuid,jsonb,timestamp with time zone)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.ingest_analytics_event(text,uuid,uuid,jsonb,timestamp with time zone)', 'EXECUTE')
  and has_function_privilege('service_role', 'public.ingest_analytics_event(text,uuid,uuid,jsonb,timestamp with time zone)', 'EXECUTE'),
  'ingest_analytics_event 는 service_role만'
);

select ok(
  not has_function_privilege('authenticated', 'public.aggregate_weekly_kpis(date)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.aggregate_club_weekly_kpis(uuid,date)', 'EXECUTE')
  and has_function_privilege('service_role', 'public.aggregate_weekly_kpis(date)', 'EXECUTE')
  and has_function_privilege('service_role', 'public.aggregate_club_weekly_kpis(uuid,date)', 'EXECUTE'),
  'aggregate_* 는 service_role만'
);

-- ── P6: analytics_events 클라이언트 직접 접근 거부
select test_as_user('a1111111-1111-4111-8111-111111111111');
select throws_ok(
  $$insert into public.analytics_events (user_id, club_id, name)
    values (
      'a1111111-1111-4111-8111-111111111111',
      (select club from tmp_g),
      'session_start'
    )$$,
  '42501',
  null,
  'P6: analytics_events 클라이언트 insert 거부'
);
select throws_ok(
  $$select count(*) from public.analytics_events$$,
  '42501',
  null,
  'P6: analytics_events 클라이언트 select 거부'
);
reset role;

-- ── 운영진 설정 · 회원 거부
select test_as_user('b2222222-2222-4222-8222-222222222222');
select throws_ok(
  $$select public.set_club_analytics_settings((select club from tmp_g), 30)$$,
  '42501',
  'FORBIDDEN',
  '회원은 set_club_analytics_settings 거부'
);
select throws_ok(
  $$select public.get_club_weekly_kpis((select club from tmp_g), null, null)$$,
  '42501',
  'FORBIDDEN',
  '회원은 get_club_weekly_kpis 거부'
);
reset role;

select test_as_user('c3333333-3333-4333-8333-333333333333');
select throws_ok(
  $$select public.get_club_weekly_kpis((select club from tmp_g), null, null)$$,
  '42501',
  'FORBIDDEN',
  '다른 클럽 운영진은 get_club_weekly_kpis 거부'
);
reset role;

select test_as_user('a1111111-1111-4111-8111-111111111111');
select is(
  (public.set_club_analytics_settings((select club from tmp_g), 30)->>'chat_roster_size')::int,
  30,
  '운영진 단톡 인원 30 저장'
);
reset role;

-- ── 시드: 지난주(UTC 월요일) 일정·RSVP·경기·이벤트
create temporary table tmp_week as
  select public.analytics_week_start(now()) - 7 as week_start;
grant select on tmp_week to authenticated, service_role;

create temporary table tmp_bounds as
  select
    (week_start::timestamp at time zone 'utc') as w_start,
    ((week_start + 7)::timestamp at time zone 'utc') as w_end,
    week_start
  from tmp_week;
grant select on tmp_bounds to authenticated, service_role;

insert into public.events (
  id, club_id, kind, title, starts_at, created_by, created_at
)
select
  'e1111111-1111-4111-8111-111111111111',
  club,
  'regular',
  '정모',
  (select w_start + interval '2 days' from tmp_bounds),
  'a1111111-1111-4111-8111-111111111111',
  (select w_start + interval '1 hour' from tmp_bounds)
from tmp_g;

insert into public.event_rsvps (event_id, user_id, status, responded_at)
values
  ('e1111111-1111-4111-8111-111111111111', 'a1111111-1111-4111-8111-111111111111', 'going',
   (select w_start + interval '3 hours' from tmp_bounds)),
  ('e1111111-1111-4111-8111-111111111111', 'b2222222-2222-4222-8222-222222222222', 'going',
   (select w_start + interval '4 hours' from tmp_bounds));

insert into public.notices (id, club_id, title, body, created_by, created_at)
select
  'n1111111-1111-4111-8111-111111111111',
  club,
  '공지',
  '본문',
  'a1111111-1111-4111-8111-111111111111',
  (select w_start + interval '2 hours' from tmp_bounds)
from tmp_g;

insert into public.matches (
  id, club_id, sport, event_id, played_at, status, entered_by, created_at, confirmed_at
)
select
  'm1111111-1111-4111-8111-111111111111',
  club,
  'golf',
  'e1111111-1111-4111-8111-111111111111',
  (select w_start + interval '2 days' from tmp_bounds),
  'confirmed',
  'a1111111-1111-4111-8111-111111111111',
  (select w_start + interval '5 hours' from tmp_bounds),
  (select w_start + interval '6 hours' from tmp_bounds)
from tmp_g;

insert into public.match_participants (match_id, user_id, side, result)
values
  ('m1111111-1111-4111-8111-111111111111', 'a1111111-1111-4111-8111-111111111111', 0, 0),
  ('m1111111-1111-4111-8111-111111111111', 'b2222222-2222-4222-8222-222222222222', 0, 0);

set local role service_role;
select lives_ok(
  $$select public.ingest_analytics_event(
      'session_start',
      (select club from tmp_g),
      'b2222222-2222-4222-8222-222222222222',
      '{}'::jsonb,
      (select w_start + interval '30 minutes' from tmp_bounds)
    )$$,
  'service_role ingest session_start'
);

select throws_ok(
  $$select public.ingest_analytics_event(
      'not_a_real_event',
      (select club from tmp_g),
      null,
      '{}'::jsonb,
      now()
    )$$,
  'P0001',
  'VALIDATION_FAILED',
  '알 수 없는 이벤트 이름 거부'
);

select is(
  (public.aggregate_club_weekly_kpis(
    (select club from tmp_g),
    (select week_start from tmp_week)
  )).active_members,
  2,
  '집계 active_members = 2'
);

select is(
  (select chat_roster_size from public.analytics_weekly_kpis
    where club_id = (select club from tmp_g)
      and week_start = (select week_start from tmp_week)),
  30,
  '집계 chat_roster_size = 30'
);

select is(
  (select rsvp_responded from public.analytics_weekly_kpis
    where club_id = (select club from tmp_g)
      and week_start = (select week_start from tmp_week)),
  2,
  '집계 rsvp_responded = 2'
);

select is(
  (select rsvp_eligible from public.analytics_weekly_kpis
    where club_id = (select club from tmp_g)
      and week_start = (select week_start from tmp_week)),
  2,
  '집계 rsvp_eligible = active×일정 = 2'
);

select is(
  (select events_created + notices_created from public.analytics_weekly_kpis
    where club_id = (select club from tmp_g)
      and week_start = (select week_start from tmp_week)),
  2,
  '운영진 주간 사용(일정+공지) = 2'
);

select is(
  (select matches_entered from public.analytics_weekly_kpis
    where club_id = (select club from tmp_g)
      and week_start = (select week_start from tmp_week)),
  1,
  'matches_entered = 1'
);

select is(
  (select matches_confirmed from public.analytics_weekly_kpis
    where club_id = (select club from tmp_g)
      and week_start = (select week_start from tmp_week)),
  1,
  'matches_confirmed = 1'
);

select ok(
  (select weekly_active_users from public.analytics_weekly_kpis
    where club_id = (select club from tmp_g)
      and week_start = (select week_start from tmp_week)) >= 2,
  'WAU ≥ 2 (RSVP·경기·세션)'
);

select is(
  public.aggregate_weekly_kpis((select week_start from tmp_week)),
  2,
  '전 클럽 집계 2개 클럽'
);
reset role;

-- ── 만족도 보존 · 조회
select test_as_user('a1111111-1111-4111-8111-111111111111');
select is(
  (public.set_weekly_satisfaction(
    (select club from tmp_g),
    (select week_start from tmp_week),
    3, 4
  )->>'satisfaction_positive')::int,
  3,
  '운영진 만족도 3/4 저장'
);
reset role;

set local role service_role;
select public.aggregate_club_weekly_kpis(
  (select club from tmp_g),
  (select week_start from tmp_week)
);
reset role;

select is(
  (select satisfaction_positive from public.analytics_weekly_kpis
    where club_id = (select club from tmp_g)
      and week_start = (select week_start from tmp_week)),
  3,
  '재집계 후에도 만족도 보존'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
select ok(
  abs(
    (public.get_club_weekly_kpis(
      (select club from tmp_g),
      (select week_start from tmp_week),
      (select week_start from tmp_week)
    )->'weeks'->0->'metrics'->'join_rate'->>'value')::numeric
    - (2::numeric / 30)
  ) < 0.0000001,
  'get_club_weekly_kpis join_rate = 2/30'
);

select is(
  (public.get_club_weekly_kpis(
    (select club from tmp_g),
    (select week_start from tmp_week),
    (select week_start from tmp_week)
  )->'weeks'->0->'metrics'->'confirm_rate'->>'met')::boolean,
  true,
  'confirm_rate 100% → met'
);

select ok(
  (public.get_club_weekly_kpis(
    (select club from tmp_g),
    (select week_start from tmp_week),
    (select week_start from tmp_week)
  )->'weeks'->0->>'met_count')::int >= 4,
  'met_count ≥ 4 → launch_ready 후보'
);

-- 운영진도 raw 이벤트 행을 직접 못 봄 (grant 없음)
select throws_ok(
  $$select * from public.analytics_events where club_id = (select club from tmp_g)$$,
  '42501',
  null,
  '운영진도 analytics_events 직접 select 거부'
);
reset role;

-- 설정 테이블: 회원 select 0행 (RLS)
select test_as_user('b2222222-2222-4222-8222-222222222222');
select is(
  (select count(*)::int from public.club_analytics_settings
    where club_id = (select club from tmp_g)),
  0,
  '회원은 club_analytics_settings 행 0'
);
reset role;

select test_as_user('a1111111-1111-4111-8111-111111111111');
select is(
  (select chat_roster_size from public.club_analytics_settings
    where club_id = (select club from tmp_g)),
  30,
  '운영진은 club_analytics_settings 읽기'
);
reset role;

select ok(
  exists (
    select 1 from public.merge_member_reference_targets()
    where table_name = 'analytics_events' and column_name = 'user_id'
  ),
  'merge 대상에 analytics_events.user_id'
);

select is(
  public.analytics_week_start(timestamptz '2026-12-14 15:00:00+00'),
  date '2026-12-14',
  'analytics_week_start UTC 월요일'
);

select is(
  public.analytics_safe_rate(21, 30),
  0.7,
  'analytics_safe_rate 21/30 = 0.7'
);

select * from finish();
rollback;

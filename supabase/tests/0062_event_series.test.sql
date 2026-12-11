-- T-020c: 반복 일정 시리즈 (FR-A31, TC-DB-SER-01~04·11, 05_API create_series·preview_series·extend_series)
-- 규칙 계산 벡터는 0062_recurrence_vectors.test.sql (core와 공용)
begin;
create extension if not exists pgtap with schema extensions;
select plan(30);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('a1111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','o@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('b2222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','m@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('c3333333-3333-4333-8333-333333333333','00000000-0000-0000-0000-000000000000','authenticated','authenticated','x@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());
insert into public.profiles(id,nickname) values
 ('a1111111-1111-4111-8111-111111111111','o'),
 ('b2222222-2222-4222-8222-222222222222','m'),
 ('c3333333-3333-4333-8333-333333333333','x');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.create_club('반복골프','golf',null,'KR','event_first',null);
select public.create_club('반복족구','jokgu',null,'KR','event_first',null);
reset role;

create temporary table tmp_c as
select (select id from clubs where name='반복골프') as club,
       (select id from clubs where name='반복족구') as jclub;
grant select on tmp_c to authenticated;
insert into club_members(club_id,user_id,role,status)
select club, 'b2222222-2222-4222-8222-222222222222', 'member', 'active' from tmp_c;

create temporary table tmp_s (k text primary key, r jsonb);
grant all on tmp_s to authenticated;

select test_as_user('a1111111-1111-4111-8111-111111111111');
create temporary table tmp_place as
select public.upsert_place(jsonb_build_object(
  'club_id', club, 'name', '솔빛CC', 'map_url', 'https://map.naver.com/p/sol')) as id
from tmp_c;

-- TC-DB-SER-01: 매월 셋째 일요일, 1년 → 1월~12월 12개, KST 같은 시각
insert into tmp_s select 'monthly', public.create_series(jsonb_build_object(
  'club_id', club,
  'rrule', 'FREQ=MONTHLY;BYDAY=3SU',
  'dtstart_local', '2030-01-20T07:30:00',
  'until_date', '2030-12-31',
  'template', jsonb_build_object(
    'title', '굿샷 월례회', 'kind', 'tournament', 'duration_min', 300,
    'place_id', (select id from tmp_place), 'place_name', '무시됨',
    'capacity', 24, 'rsvp_deadline_offset_min', 2220,
    'round_kind', 'field', 'course_name', '솔빛 OUT', 'tee_offset_min', 12,
    'facilitator_ids', jsonb_build_array('a1111111-1111-4111-8111-111111111111')
  )
)) from tmp_c;
reset role;

create temporary table tmp_m as
select e.* from events e where e.series_id = ((select r from tmp_s where k='monthly')->>'series_id')::uuid;

select is((select count(*)::int from tmp_m), 12, 'TC-DB-SER-01 매월 셋째 일요일 1년은 12개');
select is(
  (select array_agg(series_index order by starts_at) from tmp_m),
  (select array_agg(g) from generate_series(1, 12) g),
  '회차 번호는 1..12'
);
select is(
  (select array_agg(to_char(starts_at at time zone 'Asia/Seoul', 'MM-DD HH24:MI') order by starts_at) from tmp_m),
  array['01-20 07:30','02-17 07:30','03-17 07:30','04-21 07:30','05-19 07:30','06-16 07:30',
        '07-21 07:30','08-18 07:30','09-15 07:30','10-20 07:30','11-17 07:30','12-15 07:30'],
  '클럽 시간대(KST) 기준 셋째 일요일 07:30'
);
select is(
  jsonb_array_length((select r from tmp_s where k='monthly')->'event_ids'),
  12,
  'create_series는 만든 일정 id 12개를 돌려준다'
);
select ok(
  (select bool_and(
     title = '굿샷 월례회' and kind = 'tournament'
     and ends_at = starts_at + interval '300 minutes'
     and rsvp_deadline = starts_at - interval '2220 minutes'
     and tee_time = starts_at + interval '12 minutes'
     and capacity = 24 and round_kind = 'field' and course_name = '솔빛 OUT'
     and place_id = (select id from tmp_place) and place_name = '솔빛CC'
     and place_url = 'https://map.naver.com/p/sol'
     and recurrence = 'FREQ=MONTHLY;BYDAY=3SU')
   from tmp_m),
  '틀(제목·시간·마감·티타임·정원·저장 장소)이 회차마다 들어간다'
);
select is(
  (select count(*)::int from event_facilitators where event_id in (select id from tmp_m)),
  12,
  '진행자는 회차마다 지정된다'
);
select ok(
  (select tz = 'Asia/Seoul' and generated_until = '2030-12-15' and until_date = '2030-12-31'
     and max_count is null and created_by = 'a1111111-1111-4111-8111-111111111111'
     and template->>'place_name' = '솔빛CC'
   from event_series where id = ((select r from tmp_s where k='monthly')->>'series_id')::uuid),
  '시리즈 행: 시간대 복사, 만든 범위, 장소는 저장 장소 이름으로'
);
select is(
  (select count(*)::int from notifications
   where key = 'event.created' and user_id = 'b2222222-2222-4222-8222-222222222222'
     and club_id = (select club from tmp_c)),
  1,
  '12개를 만들어도 회원에게 생성 알림은 1번'
);

-- TC-DB-SER-02: 매월 31일은 없는 달을 건너뛰고, 말일(-1)은 매달
select test_as_user('a1111111-1111-4111-8111-111111111111');
insert into tmp_s select 'd31', public.create_series(jsonb_build_object(
  'club_id', jclub, 'rrule', 'FREQ=MONTHLY;BYMONTHDAY=31',
  'dtstart_local', '2030-01-31T19:00:00', 'until_date', '2030-12-31',
  'template', jsonb_build_object('title', '말일 모임', 'round_kind', 'field', 'tee_offset_min', 10)
)) from tmp_c;
insert into tmp_s select 'dlast', public.create_series(jsonb_build_object(
  'club_id', jclub, 'rrule', 'FREQ=MONTHLY;BYMONTHDAY=-1',
  'dtstart_local', '2030-01-31T19:00:00', 'until_date', '2030-12-31',
  'template', jsonb_build_object('title', '말일 모임')
)) from tmp_c;
reset role;
select is(
  (select count(*)::int from events where series_id = ((select r from tmp_s where k='d31')->>'series_id')::uuid),
  7,
  'TC-DB-SER-02 매월 31일 1년은 7개(31일 없는 달 건너뜀)'
);
select is(
  (select count(*)::int from events where series_id = ((select r from tmp_s where k='dlast')->>'series_id')::uuid),
  12,
  'TC-DB-SER-02 말일은 매달 12개'
);
select ok(
  (select bool_and(round_kind is null and tee_time is null) from events
   where series_id = ((select r from tmp_s where k='d31')->>'series_id')::uuid),
  '골프가 아닌 클럽은 라운드 정보를 저장하지 않는다'
);

-- TC-DB-SER-03: 매주 화·목 10회 → 정확히 10개, extend_series가 더 만들지 않음
select test_as_user('a1111111-1111-4111-8111-111111111111');
insert into tmp_s select 'tt', public.create_series(jsonb_build_object(
  'club_id', jclub, 'rrule', 'FREQ=WEEKLY;BYDAY=TU,TH',
  'dtstart_local', '2030-01-01T20:00:00', 'max_count', 10,
  'template', jsonb_build_object('title', '화목 족구')
)) from tmp_c;
-- '계속' 매주 토요일 → 12주치
insert into tmp_s select 'sat', public.create_series(jsonb_build_object(
  'club_id', jclub, 'rrule', 'FREQ=WEEKLY;INTERVAL=1;BYDAY=SA',
  'dtstart_local', '2030-01-05T08:00:00',
  'template', jsonb_build_object('title', '토요 족구')
)) from tmp_c;
-- '계속' 매월 → 12개월치
insert into tmp_s select 'mcont', public.create_series(jsonb_build_object(
  'club_id', club, 'rrule', 'FREQ=MONTHLY;BYDAY=-1SA',
  'dtstart_local', '2030-01-05T08:00:00',
  'template', jsonb_build_object('title', '마지막 토요일')
)) from tmp_c;
reset role;

create or replace function series_count(p_k text) returns int language sql as $$
  select count(*)::int from events where series_id = ((select r from tmp_s where k = p_k)->>'series_id')::uuid
$$;

select is(series_count('tt'), 10, 'TC-DB-SER-03 매주 화·목 10회는 10개');
select is(series_count('sat'), 12, '계속 매주는 12주치를 미리 만든다');
select is(series_count('mcont'), 12, '계속 매월은 12개월치를 미리 만든다');

-- TC-DB-SER-04: extend_series 2번 → 중복 0, 끝이 정해진 시리즈는 늘지 않음
select is(public.extend_series(), 0, '이미 12주·12개월치가 있으면 extend_series는 만들 게 없다');
select is(public.extend_series(), 0, 'TC-DB-SER-04 두 번 돌려도 중복 0');
select is(series_count('tt'), 10, 'TC-DB-SER-03 횟수가 정해진 시리즈는 extend_series가 늘리지 않는다');

-- 하루가 지나 범위가 늘어난 것처럼 뒤 3회를 지우면 extend_series가 이어서 채운다
delete from events
where series_id = ((select r from tmp_s where k='sat')->>'series_id')::uuid and series_index > 9;
select is(public.extend_series(), 3, 'extend_series가 빠진 뒤 회차를 이어서 만든다');
select is(
  (select array_agg(series_index order by series_index) from events
   where series_id = ((select r from tmp_s where k='sat')->>'series_id')::uuid),
  (select array_agg(g) from generate_series(1, 12) g),
  '이어 만든 회차 번호도 이어진다(고유)'
);

-- 끝낸 시리즈는 이어 만들지 않는다
update event_series set ended_at = now()
where id = ((select r from tmp_s where k='sat')->>'series_id')::uuid;
delete from events
where series_id = ((select r from tmp_s where k='sat')->>'series_id')::uuid and series_index = 12;
select is(public.extend_series(), 0, '끝낸 시리즈는 extend_series 대상이 아니다');

-- 호환: upsert_event에 recurrence(매주)를 주면 12회 시리즈
select test_as_user('a1111111-1111-4111-8111-111111111111');
create temporary table tmp_compat as
select public.upsert_event(jsonb_build_object(
  'club_id', jclub, 'title', '예전 방식', 'starts_at', '2030-03-02T08:00:00+09:00',
  'ends_at', '2030-03-02T10:00:00+09:00', 'recurrence', 'FREQ=WEEKLY;BYDAY=SA')) as id
from tmp_c;
reset role;
select ok(
  (select count(*) = 12 and count(distinct series_id) = 1
     and bool_and(ends_at - starts_at = interval '2 hours')
   from events where series_id = (select series_id from events where id = (select id from tmp_compat)))
  and (select max_count = 12 from event_series
       where id = (select series_id from events where id = (select id from tmp_compat))),
  'upsert_event의 recurrence는 create_series로 넘어가 12회 시리즈가 된다'
);

-- 검사·권한
select test_as_user('a1111111-1111-4111-8111-111111111111');
select throws_ok(
  $$select public.create_series(jsonb_build_object('club_id', jclub, 'rrule', 'FREQ=DAILY',
      'dtstart_local', '2030-01-01T08:00:00', 'max_count', 3,
      'template', jsonb_build_object('title', '매일'))) from tmp_c$$,
  'P0001', 'VALIDATION_FAILED',
  'TC-DB-SER-11 지원하지 않는 규칙(FREQ=DAILY)은 VALIDATION_FAILED'
);
select throws_ok(
  $$select public.create_series(jsonb_build_object('club_id', jclub, 'rrule', 'FREQ=WEEKLY;BYDAY=SA',
      'dtstart_local', '2030-01-01T08:00:00', 'until_date', '2032-06-01',
      'template', jsonb_build_object('title', '너무 김'))) from tmp_c$$,
  'P0001', 'VALIDATION_FAILED',
  '끝 날짜는 시작부터 2년 안이어야 한다'
);
select throws_ok(
  $$select public.create_series(jsonb_build_object('club_id', jclub, 'rrule', 'FREQ=MONTHLY;BYMONTHDAY=31',
      'dtstart_local', '2030-02-01T08:00:00', 'until_date', '2030-02-28',
      'template', jsonb_build_object('title', '회차 없음'))) from tmp_c$$,
  'P0001', 'VALIDATION_FAILED',
  '만들 회차가 없으면 VALIDATION_FAILED'
);

select test_as_user('b2222222-2222-4222-8222-222222222222');
select throws_ok(
  $$select public.create_series(jsonb_build_object('club_id', club, 'rrule', 'FREQ=WEEKLY;BYDAY=SA',
      'dtstart_local', '2030-01-01T08:00:00', 'max_count', 2,
      'template', jsonb_build_object('title', '회원'))) from tmp_c$$,
  'P0001', 'FORBIDDEN',
  '회원은 반복 일정을 만들 수 없다'
);
select throws_ok(
  $$insert into event_series (club_id, rrule, dtstart_local, tz, template, generated_until, created_by)
    select club, 'FREQ=WEEKLY;BYDAY=SA', '2030-01-01', 'Asia/Seoul', '{}', '2030-01-01',
           'b2222222-2222-4222-8222-222222222222' from tmp_c$$,
  '42501', null,
  '회원이 event_series에 직접 쓰면 거부된다'
);
select ok(
  (select count(*) = 2 from event_series where club_id = (select club from tmp_c)),
  '회원은 자기 클럽 시리즈를 읽는다'
);
select is(
  public.preview_series('FREQ=MONTHLY;BYDAY=3SU', '2030-01-20T07:30:00', '2030-12-31', null, 3),
  array['2030-01-20T07:30:00+09:00','2030-02-17T07:30:00+09:00','2030-03-17T07:30:00+09:00']::timestamptz[],
  'preview_series는 회원도 쓰고 클럽 시간대 기준 시각을 돌려준다'
);

select test_as_user('c3333333-3333-4333-8333-333333333333');
select is(
  (select count(*)::int from event_series),
  0,
  '클럽 밖 사용자는 시리즈를 못 본다'
);
reset role;
select set_config('request.jwt.claim.sub', '', true);
select throws_ok(
  $$select public.preview_series('FREQ=WEEKLY;BYDAY=SA', '2030-01-01T08:00:00', null, null, 3, 'Mars/Base')$$,
  'P0001', 'NOT_AUTHENTICATED',
  '로그인 없이는 미리보기를 못 쓴다'
);

select * from finish();
rollback;

-- T-020e: 연간 일정표 (FR-A33, TC-DB-SER-13~15, 05_API get_series_plan·update_series_plan·copy_series_next_year)
begin;
create extension if not exists pgtap with schema extensions;
select plan(31);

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
select public.create_club('연간골프','golf',null,'KR','event_first',null);
select public.create_club('연간족구','jokgu',null,'KR','event_first',null);
reset role;

create temporary table tmp_c as
select (select id from clubs where name='연간골프') as club,
       (select id from clubs where name='연간족구') as jclub;
grant select on tmp_c to authenticated;
insert into club_members(club_id,user_id,role,status)
select club, 'b2222222-2222-4222-8222-222222222222', 'member', 'active' from tmp_c;

create temporary table tmp_r (k text primary key, r jsonb);
grant all on tmp_r to authenticated;

select test_as_user('a1111111-1111-4111-8111-111111111111');
create temporary table tmp_place as
select
  public.upsert_place(jsonb_build_object('club_id', club, 'name', '솔빛CC')) as sol,
  public.upsert_place(jsonb_build_object('club_id', club, 'name', '하늘숲CC')) as sky,
  public.upsert_place(jsonb_build_object('club_id', club, 'name', '닫은CC')) as old
from tmp_c;
grant select on tmp_place to authenticated;
insert into tmp_r select 'series', public.create_series(jsonb_build_object(
  'club_id', club,
  'rrule', 'FREQ=MONTHLY;BYDAY=3SU',
  'dtstart_local', '2030-01-01T07:30:00',
  'until_date', '2030-12-31',
  'template', jsonb_build_object(
    'title', '굿샷 월례회', 'kind', 'tournament', 'duration_min', 300,
    'place_id', (select sol from tmp_place), 'tee_offset_min', 12
  )
)) from tmp_c;
insert into tmp_r select 'other', public.create_series(jsonb_build_object(
  'club_id', club, 'rrule', 'FREQ=WEEKLY;BYDAY=SA', 'dtstart_local', '2030-01-05T09:00:00',
  'template', jsonb_build_object('title', '계속 정모')
)) from tmp_c;
select public.archive_place((select old from tmp_place));
reset role;

create or replace function sid(p_k text default 'series') returns uuid language sql as $$
  select (r->>'series_id')::uuid from tmp_r where k = p_k
$$;
grant execute on function sid(text) to authenticated;
create or replace function ev(i int) returns uuid language sql as $$
  select id from events where series_id = sid() and series_index = i
$$;
grant execute on function ev(int) to authenticated;

update event_series set season_label = '2030 월례회' where id = sid();

-- 회원 b가 2·7회차에 참석 응답, 1회차는 출석 기록이 있다
select test_as_user('b2222222-2222-4222-8222-222222222222');
select public.rsvp(ev(i), 'going') from unnest(array[2, 7]) i;
reset role;
insert into attendance(event_id, user_id, method) values (ev(1), 'b2222222-2222-4222-8222-222222222222', 'admin');

-- ── get_series_plan: 회원도 읽는다 (TC-DB-SER-15) ──
select test_as_user('b2222222-2222-4222-8222-222222222222');
insert into tmp_r select 'plan0', public.get_series_plan(sid());
reset role;
select is(jsonb_array_length((select r->'items' from tmp_r where k='plan0')), 12, '회원이 연간 일정표 12회차를 본다');
select ok(
  (select r->'series'->>'title' = '굿샷 월례회' and r->'series'->>'season_label' = '2030 월례회'
          and r->'series'->>'place_name' = '솔빛CC' and r->'series'->'next_series_id' = 'null'::jsonb
   from tmp_r where k='plan0'),
  '시리즈 제목·시즌 이름·기본 장소, 이어 만든 해는 아직 없다'
);
select ok(
  (select (r->'items'->0->>'has_records')::boolean and not (r->'items'->1->>'has_records')::boolean
          and (r->'items'->0->>'series_index')::int = 1
   from tmp_r where k='plan0'),
  '회차 순서대로, 기록 있는 회차가 표시된다'
);
select test_as_user('c3333333-3333-4333-8333-333333333333');
select throws_ok(format('select public.get_series_plan(%L::uuid)', sid()), 'P0001', 'FORBIDDEN', '클럽 밖 사람은 못 본다');
reset role;

-- ── TC-DB-SER-15: 회원이 update_series_plan ──
select test_as_user('b2222222-2222-4222-8222-222222222222');
select throws_ok(
  format('select public.update_series_plan(%L::uuid, %L::jsonb)', sid(),
    jsonb_build_array(jsonb_build_object('event_id', ev(7), 'cancel', true))),
  'P0001', 'FORBIDDEN', 'TC-DB-SER-15 회원은 일정표를 고칠 수 없다'
);
reset role;

-- ── TC-DB-SER-13: 2월 장소, 7·8월 취소, 기록 있는 1월 시각 → 한 번에 ──
select test_as_user('a1111111-1111-4111-8111-111111111111');
insert into tmp_r values ('save', public.update_series_plan(sid(), jsonb_build_array(
  jsonb_build_object('event_id', ev(1), 'starts_at', '2030-01-20T08:00:00+09:00'),
  jsonb_build_object('event_id', ev(2), 'place_id', (select sky from tmp_place),
                     'tee_time', '2030-02-17T08:10:00+09:00'),
  jsonb_build_object('event_id', ev(7), 'cancel', true),
  jsonb_build_object('event_id', ev(8), 'cancel', true)
)));
reset role;
select is(
  (select r from tmp_r where k='save'),
  '{"updated": 1, "cancelled": 2, "skipped_with_records": 1}'::jsonb,
  'TC-DB-SER-13 2월 수정·7·8월 취소, 기록 있는 1월은 건너뛴다'
);
select ok(
  (select place_name = '하늘숲CC' and overridden @> array['place', 'tee']
          and to_char(tee_time at time zone 'Asia/Seoul', 'HH24:MI') = '08:10'
   from events where id = ev(2)),
  '2월은 하늘숲CC·티오프 08:10, 따로 고친 항목이 남는다'
);
select ok(
  (select bool_and(cancelled_at is not null and cancel_reason is null) from events where id in (ev(7), ev(8))),
  '7·8월은 쉬는 달(취소)'
);
select is(
  (select to_char(starts_at at time zone 'Asia/Seoul', 'HH24:MI') from events where id = ev(1)),
  '07:30',
  '기록 있는 1월은 그대로'
);
select is(
  (select count(*)::int from notifications
   where key = 'event.updated' and user_id = 'b2222222-2222-4222-8222-222222222222'),
  1,
  'TC-DB-SER-13 응답자 알림은 1번'
);
select is(
  (select deeplink from notifications
   where key = 'event.updated' and user_id = 'b2222222-2222-4222-8222-222222222222'),
  '/club/series/' || sid()::text,
  '알림을 누르면 연간 일정표로'
);
select is(
  (select count(*)::int from events where series_id = sid() and cancelled_at is null),
  10,
  '나머지 회차는 그대로'
);

-- 날짜를 옮기면 끝·티오프도 같이 옮겨진다
select test_as_user('a1111111-1111-4111-8111-111111111111');
insert into tmp_r values ('move', public.update_series_plan(sid(), jsonb_build_array(
  jsonb_build_object('event_id', ev(3), 'starts_at', '2030-03-24T07:00:00+09:00')
)));
reset role;
select ok(
  (select to_char(starts_at at time zone 'Asia/Seoul', 'MM-DD HH24:MI') = '03-24 07:00'
          and ends_at = starts_at + interval '300 minutes'
          and tee_time = starts_at + interval '12 minutes'
          and 'time' = any (overridden)
   from events where id = ev(3)),
  '3월을 24일 07:00으로, 끝·티오프도 같이'
);
select test_as_user('a1111111-1111-4111-8111-111111111111');
insert into tmp_r values ('place_name', public.update_series_plan(sid(), jsonb_build_array(
  jsonb_build_object('event_id', ev(4), 'place_id', null, 'place_name', '임시 스크린', 'place_url', null)
)));
reset role;
select ok(
  (select place_id is null and place_name = '임시 스크린' from events where id = ev(4)),
  '저장 안 한 장소 이름도 쓸 수 있다'
);

-- 검증
select test_as_user('a1111111-1111-4111-8111-111111111111');
select throws_ok(
  format('select public.update_series_plan(%L::uuid, %L::jsonb)', sid(),
    jsonb_build_array(jsonb_build_object('event_id', ev(7), 'place_id', (select sky from tmp_place)))),
  'P0001', 'VALIDATION_FAILED', '취소된 회차는 고칠 수 없다'
);
select throws_ok(
  format('select public.update_series_plan(%L::uuid, %L::jsonb)', sid(),
    jsonb_build_array(jsonb_build_object('event_id', ev(5), 'starts_at', '2020-01-01T00:00:00Z'))),
  'P0001', 'VALIDATION_FAILED', '지난 날짜로 옮길 수 없다'
);
select throws_ok(
  format('select public.update_series_plan(%L::uuid, %L::jsonb)', sid(),
    jsonb_build_array(jsonb_build_object('event_id', ev(5), 'place_id', (select old from tmp_place)))),
  'P0001', 'VALIDATION_FAILED', '보관한 장소는 고를 수 없다'
);
select throws_ok(
  format('select public.update_series_plan(%L::uuid, %L::jsonb)', sid(),
    jsonb_build_array(jsonb_build_object('event_id', ev(5), 'cancel', true),
                      jsonb_build_object('event_id', ev(5), 'cancel', true))),
  'P0001', 'VALIDATION_FAILED', '같은 회차를 두 번 보낼 수 없다'
);
select throws_ok(
  format('select public.update_series_plan(%L::uuid, %L::jsonb)', sid(),
    jsonb_build_array(jsonb_build_object('event_id', ev(5), 'title', 'x'))),
  'P0001', 'VALIDATION_FAILED', '일정표에서 바꾸지 않는 항목은 거절'
);
select throws_ok(
  format('select public.update_series_plan(%L::uuid, %L::jsonb)', sid(),
    jsonb_build_array(jsonb_build_object('event_id', ev(5), 'tee_time', '2030-05-20T07:30:00+09:00'))),
  'P0001', 'VALIDATION_FAILED', '티오프가 시작에서 12시간 넘게 떨어지면 거절'
);
select throws_ok(
  format('select public.update_series_plan(%L::uuid, %L::jsonb)', sid('other'),
    jsonb_build_array(jsonb_build_object('event_id', ev(5), 'cancel', true))),
  'P0001', 'NOT_FOUND', '다른 시리즈의 회차는 못 고친다'
);
select throws_ok(
  format('select public.update_series_plan(%L::uuid, %L::jsonb)', sid(), '[]'),
  'P0001', 'VALIDATION_FAILED', '빈 목록은 거절'
);
reset role;

-- ── TC-DB-SER-14: copy_series_next_year(carry_month_places) ──
select test_as_user('b2222222-2222-4222-8222-222222222222');
select throws_ok(
  format('select public.copy_series_next_year(%L::uuid, true)', sid()),
  'P0001', 'FORBIDDEN', '회원은 다음 해를 만들 수 없다'
);
reset role;
select test_as_user('a1111111-1111-4111-8111-111111111111');
insert into tmp_r select 'next', public.copy_series_next_year(sid(), true);
reset role;
select is(jsonb_array_length((select r->'event_ids' from tmp_r where k='next')), 12, 'TC-DB-SER-14 다음 해 12회');
select ok(
  (select next_of = sid() and season_label = '2031 월례회' and until_date = '2031-12-31'
   from event_series where id = sid('next')),
  'next_of로 잇고, 시즌 이름·끝 날짜도 다음 해로'
);
select is(
  (select array_agg(to_char(starts_at at time zone 'Asia/Seoul', 'MM-DD HH24:MI') order by series_index)
   from events where series_id = sid('next')),
  array['01-19 07:30','02-16 07:30','03-16 07:30','04-20 07:30','05-18 07:30','06-15 07:30',
        '07-20 07:30','08-17 07:30','09-21 07:30','10-19 07:30','11-16 07:30','12-21 07:30'],
  '2031년 매월 셋째 일요일, 첫 회도 빠지지 않는다'
);
select ok(
  (select bool_and(case
     when extract(month from starts_at at time zone 'Asia/Seoul') = 2 then place_name = '하늘숲CC' and overridden = array['place']
     when extract(month from starts_at at time zone 'Asia/Seoul') = 4 then place_name = '임시 스크린'
     else place_name = '솔빛CC' and overridden = '{}'
   end and cancelled_at is null)
   from events where series_id = sid('next')),
  'TC-DB-SER-14 바꾼 달 장소만 가져오고, 쉬는 달은 가져오지 않는다'
);
select test_as_user('a1111111-1111-4111-8111-111111111111');
select is(
  (public.get_series_plan(sid())->'series'->>'next_series_id')::uuid,
  sid('next'),
  '올해 일정표에서 이어 만든 해를 찾는다'
);
select throws_ok(
  format('select public.copy_series_next_year(%L::uuid, true)', sid()),
  'P0001', 'INVALID_STATE', '이미 이어 만들었으면 다시 못 만든다'
);
select throws_ok(
  format('select public.copy_series_next_year(%L::uuid, false)', sid('other')),
  'P0001', 'VALIDATION_FAILED', '끝 없는 반복은 해가 없어 이어 만들 수 없다'
);
insert into tmp_r select 'next2', public.copy_series_next_year(sid('next'), false);
reset role;
select ok(
  (select bool_and(place_name = '솔빛CC' and overridden = '{}') from events where series_id = sid('next2')),
  '장소를 가져오지 않으면 모두 기본 장소'
);

select * from finish();
rollback;

-- T-020d: 반복 일정 수정·취소 범위 (FR-A32, TC-DB-SER-05~10, 05_API update_series·cancel_event)
begin;
create extension if not exists pgtap with schema extensions;
select plan(39);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('a1111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','o@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('b2222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','m@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());
insert into public.profiles(id,nickname) values
 ('a1111111-1111-4111-8111-111111111111','o'),
 ('b2222222-2222-4222-8222-222222222222','m');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.create_club('범위골프','golf',null,'KR','event_first',null);
select public.create_club('범위족구','jokgu',null,'KR','event_first',null);
reset role;

create temporary table tmp_c as
select (select id from clubs where name='범위골프') as club,
       (select id from clubs where name='범위족구') as jclub;
grant select on tmp_c to authenticated;
insert into club_members(club_id,user_id,role,status)
select x, 'b2222222-2222-4222-8222-222222222222', 'member', 'active'
from tmp_c, unnest(array[club, jclub]) x;

create temporary table tmp_r (k text primary key, r jsonb);
grant all on tmp_r to authenticated;

select test_as_user('a1111111-1111-4111-8111-111111111111');
create temporary table tmp_place as
select
  public.upsert_place(jsonb_build_object('club_id', club, 'name', '솔빛CC')) as sol,
  public.upsert_place(jsonb_build_object('club_id', club, 'name', '하늘숲CC', 'map_url', 'https://map.naver.com/p/sky')) as sky
from tmp_c;
insert into tmp_r select 'series', public.create_series(jsonb_build_object(
  'club_id', club,
  'rrule', 'FREQ=MONTHLY;BYDAY=3SU',
  'dtstart_local', '2030-01-20T07:30:00',
  'until_date', '2030-12-31',
  'template', jsonb_build_object(
    'title', '굿샷 월례회', 'kind', 'tournament', 'duration_min', 300,
    'place_id', (select sol from tmp_place), 'capacity', 24, 'rsvp_deadline_offset_min', 600,
    'tee_offset_min', 12
  )
)) from tmp_c;
reset role;

create or replace function ev(i int) returns uuid language sql as $$
  select id from events
  where series_id = (select (r->>'series_id')::uuid from tmp_r where k = 'series') and series_index = i
$$;
grant execute on function ev(int) to authenticated;

-- 회원 b가 3·5·6·7·9회차에 참석 응답
select test_as_user('b2222222-2222-4222-8222-222222222222');
select public.rsvp(ev(i), 'going') from unnest(array[3, 5, 6, 7, 9]) i;
reset role;

-- ── TC-DB-SER-05: 2회차만 장소 변경(this) → 1회차부터 following으로 시간 변경 ──
select test_as_user('a1111111-1111-4111-8111-111111111111');
insert into tmp_r values ('this', public.update_series(ev(2), 'this',
  jsonb_build_object('place_id', (select sky from tmp_place))));
reset role;
select is((select r->>'updated' from tmp_r where k='this'), '1', '이 일정만: 1개 바뀐다');
select ok(
  (select place_name = '하늘숲CC' and place_url = 'https://map.naver.com/p/sky' and 'place' = any (overridden)
   from events where id = ev(2)),
  '2회차만 하늘숲CC, 따로 고친 항목(place)이 남는다'
);
select is((select place_name from events where id = ev(3)), '솔빛CC', '다른 회차 장소는 그대로');

select test_as_user('a1111111-1111-4111-8111-111111111111');
insert into tmp_r values ('following', public.update_series(ev(1), 'following',
  jsonb_build_object('time', '08:00')));
reset role;
select is(
  (select r->>'updated' from tmp_r where k='following'),
  '11',
  'TC-DB-SER-05 following: 따로 고친 2회차를 뺀 11개가 바뀐다'
);
select ok(
  (select to_char(starts_at at time zone 'Asia/Seoul', 'HH24:MI') = '07:30' and place_name = '하늘숲CC'
   from events where id = ev(2)),
  'TC-DB-SER-05 2회차는 장소도 시간도 그대로 (덮어쓰기 안 함)'
);
select ok(
  (select bool_and(
     to_char(starts_at at time zone 'Asia/Seoul', 'HH24:MI') = '08:00'
     and ends_at = starts_at + interval '300 minutes'
     and rsvp_deadline = starts_at - interval '600 minutes'
     and tee_time = starts_at + interval '12 minutes')
   from events where id in (select ev(i) from generate_series(1, 12) i where i <> 2)),
  '나머지는 08:00, 끝·마감·티타임도 같이 옮겨진다'
);
select is(
  (select to_char(dtstart_local, 'HH24:MI') from event_series
   where id = (select (r->>'series_id')::uuid from tmp_r where k='series')),
  '08:00',
  '앞으로 만들 회차의 시각도 바뀐다'
);

-- TC-DB-SER-10: 바뀐 일정이 여러 개여도 응답자 알림은 1번
select is(
  (select count(*)::int from notifications
   where key = 'event.updated' and user_id = 'b2222222-2222-4222-8222-222222222222'),
  1,
  'TC-DB-SER-10 일정 11개가 바뀌어도 응답자 알림은 1번'
);
select is(
  (select count(*)::int from notifications
   where key = 'event.updated' and user_id = 'a1111111-1111-4111-8111-111111111111'),
  0,
  '응답하지 않은 사람에게는 보내지 않는다'
);

-- 덮어쓰기를 고르면 따로 고친 일정에도 바뀐 항목만
select test_as_user('a1111111-1111-4111-8111-111111111111');
insert into tmp_r values ('overwrite', public.update_series(ev(1), 'following',
  jsonb_build_object('capacity', 30), true));
reset role;
select ok(
  (select capacity = 30 and place_name = '하늘숲CC' and to_char(starts_at at time zone 'Asia/Seoul', 'HH24:MI') = '07:30'
   from events where id = ev(2)),
  '덮어쓰기: 2회차 정원만 바뀌고 장소·시간은 그대로'
);
select is((select r->>'updated' from tmp_r where k='overwrite'), '12', '덮어쓰기면 12개 모두');

-- 진행자도 범위로 바꾼다 (회원 b, 11·12회차)
select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.update_series(ev(11), 'following',
  jsonb_build_object('facilitator_ids', jsonb_build_array('b2222222-2222-4222-8222-222222222222')));
reset role;
select is(
  (select count(*)::int from event_facilitators
   where user_id = 'b2222222-2222-4222-8222-222222222222' and event_id in (ev(11), ev(12))),
  2,
  '진행자: 11회차부터 회원 b'
);
select is(
  (select template->'facilitator_ids' from event_series where id = (select (r->>'series_id')::uuid from tmp_r where k='series')),
  '["b2222222-2222-4222-8222-222222222222"]'::jsonb,
  '앞으로 만들 회차 진행자도'
);

-- ── TC-DB-SER-07: all 수정, 출석 기록 있는 미래 일정 + 지난 일정 ──
insert into attendance(event_id, user_id, method) values (ev(4), 'b2222222-2222-4222-8222-222222222222', 'admin');
insert into events (club_id, kind, title, starts_at, series_id, series_index, qr_secret, created_by)
select club, 'tournament', '지난 회차', now() - interval '3 days',
       (select (r->>'series_id')::uuid from tmp_r where k='series'), 0, 'x',
       'a1111111-1111-4111-8111-111111111111'
from tmp_c;
select test_as_user('a1111111-1111-4111-8111-111111111111');
insert into tmp_r values ('all', public.update_series(ev(5), 'all', jsonb_build_object('title', '굿샷 정기 월례회')));
reset role;
select is((select r->>'skipped_with_records' from tmp_r where k='all'), '1', 'TC-DB-SER-07 기록 있는 일정 수를 돌려준다');
select is((select title from events where id = ev(4)), '굿샷 월례회', '출석 기록 있는 4회차는 그대로');
select is((select title from events where series_index = 0 and title = '지난 회차' limit 1), '지난 회차', '지난 일정은 그대로');
select is((select title from events where id = ev(12)), '굿샷 정기 월례회', '나머지는 바뀐다');
select is(
  (select template->>'title' from event_series where id = (select (r->>'series_id')::uuid from tmp_r where k='series')),
  '굿샷 정기 월례회',
  '앞으로 만들 회차 제목도 바뀐다'
);

-- ── TC-DB-SER-08: 이 일정만 취소 ──
select test_as_user('a1111111-1111-4111-8111-111111111111');
insert into tmp_r values ('cancel', public.cancel_event(ev(7), 'this', '골프장 사정'));
reset role;
select is((select r->>'cancelled' from tmp_r where k='cancel'), '1', 'TC-DB-SER-08 1개 취소');
select ok(
  (select cancelled_at is not null and cancel_reason = '골프장 사정' from events where id = ev(7)),
  '삭제가 아니라 취소 표시와 사유'
);
select is(
  (select count(*)::int from notifications
   where key = 'event.cancelled' and user_id = 'b2222222-2222-4222-8222-222222222222'),
  1,
  '응답자에게 취소 알림 1번'
);
select test_as_user('b2222222-2222-4222-8222-222222222222');
select throws_ok(
  format('select public.rsvp(%L::uuid, %L)', ev(7), 'going'),
  'P0001', 'EVENT_CANCELLED', '취소된 일정에는 참석 응답을 못 한다'
);
select is(
  (public.get_event_detail(ev(7))->'event'->>'cancel_reason'),
  '골프장 사정',
  '일정 상세에 취소 사유가 보인다'
);
select ok(
  (select (x->>'cancelled_at') is not null
   from jsonb_array_elements(public.list_club_events((select club from tmp_c))) x
   where (x->>'id')::uuid = ev(7)),
  '일정 목록에도 취소 표시가 남는다'
);
reset role;

-- ── TC-DB-SER-06: 8회차부터 규칙 변경(마지막 일요일) → 시리즈 분할 ──
create temporary table tmp_old as
select id, series_index from events
where series_id = (select (r->>'series_id')::uuid from tmp_r where k='series') and series_index between 8 and 12;
select test_as_user('a1111111-1111-4111-8111-111111111111');
insert into tmp_r values ('split', public.update_series(ev(8), 'following',
  jsonb_build_object('rrule', 'FREQ=MONTHLY;BYDAY=-1SU')));
reset role;
select ok(
  (select ended_at is not null from event_series where id = (select (r->>'series_id')::uuid from tmp_r where k='series')),
  'TC-DB-SER-06 기존 시리즈는 끝난다'
);
select ok(
  (select split_from = (select (r->>'series_id')::uuid from tmp_r where k='series')
     and rrule = 'FREQ=MONTHLY;BYDAY=-1SU' and until_date = '2030-12-31'
   from event_series where id = (select (r->>'series_id')::uuid from tmp_r where k='split')),
  '새 시리즈는 split_from으로 이어지고 끝 조건을 이어받는다'
);
select ok(
  (select cancelled_at is not null from events where id = (select id from tmp_old where series_index = 9)),
  '응답 있는 9회차는 취소 표시'
);
select is(
  (select count(*)::int from events where id in (select id from tmp_old where series_index <> 9)),
  0,
  '응답 없는 8·10·11·12회차는 지운다'
);
select is(
  (select array_agg(to_char(starts_at at time zone 'Asia/Seoul', 'MM-DD HH24:MI') order by starts_at)
   from events where series_id = (select (r->>'series_id')::uuid from tmp_r where k='split')),
  array['08-25 08:00','09-29 08:00','10-27 08:00','11-24 08:00','12-29 08:00'],
  '새 규칙으로 8월~12월 마지막 일요일을 다시 만든다'
);
select ok(
  (select (r->>'recreated')::int = 5 and (r->>'cancelled')::int = 1 from tmp_r where k='split'),
  '결과: recreated 5, cancelled 1'
);
select is(
  (select count(*)::int from notifications
   where key = 'event.updated' and user_id = 'b2222222-2222-4222-8222-222222222222'),
  4,
  '분할도 응답자 알림 1번 (앞선 3번 + 1)'
);

-- ── TC-DB-SER-09: 이후 일정 모두 취소 → 시리즈 끝, extend_series 제외 ──
create or replace function wk(i int) returns uuid language sql as $$
  select id from events
  where series_id = (select (r->>'series_id')::uuid from tmp_r where k = 'weekly') and series_index = i
$$;
grant execute on function wk(int) to authenticated;
select test_as_user('a1111111-1111-4111-8111-111111111111');
insert into tmp_r select 'weekly', public.create_series(jsonb_build_object(
  'club_id', jclub, 'rrule', 'FREQ=WEEKLY;INTERVAL=1;BYDAY=TU',
  'dtstart_local', to_char((now() at time zone 'Asia/Seoul')::date + 1, 'YYYY-MM-DD') || 'T20:00:00',
  'template', jsonb_build_object('title', '화요 족구', 'duration_min', 120)
)) from tmp_c;
insert into tmp_r values ('cancel_following', public.cancel_event(wk(3), 'following'));
reset role;
select is((select r->>'cancelled' from tmp_r where k='cancel_following'), '10', 'TC-DB-SER-09 3회차부터 10개 취소');
select ok(
  (select ended_at is not null from event_series where id = (select (r->>'series_id')::uuid from tmp_r where k='weekly')),
  '시리즈는 끝난다'
);
update event_series set generated_until = generated_until - 30
where id = (select (r->>'series_id')::uuid from tmp_r where k='weekly');
select public.extend_series();
select is(
  (select count(*)::int from events where series_id = (select (r->>'series_id')::uuid from tmp_r where k='weekly')),
  12,
  'extend_series가 끝난 시리즈는 더 만들지 않는다'
);

-- ── 권한·검사 ──
select test_as_user('b2222222-2222-4222-8222-222222222222');
select throws_ok(
  format('select public.update_series(%L::uuid, %L, %L::jsonb)', ev(3), 'this', '{"title":"x"}'),
  'P0001', 'FORBIDDEN', '회원은 반복 일정을 고칠 수 없다'
);
select throws_ok(
  format('select public.cancel_event(%L::uuid)', ev(3)),
  'P0001', 'FORBIDDEN', '회원은 일정을 취소할 수 없다'
);
reset role;
select test_as_user('a1111111-1111-4111-8111-111111111111');
select throws_ok(
  format('select public.update_series(%L::uuid, %L, %L::jsonb)', ev(3), 'this', '{"rrule":"FREQ=MONTHLY;BYDAY=1SU"}'),
  'P0001', 'VALIDATION_FAILED', '이 일정만으로는 규칙을 못 바꾼다'
);
select throws_ok(
  format('select public.update_series(%L::uuid, %L, %L::jsonb)', ev(3), 'following', '{"rrule":"FREQ=DAILY"}'),
  'P0001', 'VALIDATION_FAILED', '지원하지 않는 규칙은 VALIDATION_FAILED'
);
select throws_ok(
  format('select public.update_series(%L::uuid, %L, %L::jsonb)', wk(1), 'this', '{"tee_offset_min":10}'),
  'P0001', 'VALIDATION_FAILED', '족구 일정에는 골프 항목을 못 넣는다'
);
reset role;

select * from finish();
rollback;

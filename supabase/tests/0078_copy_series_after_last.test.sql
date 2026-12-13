-- 0078: copy_series_next_year는 마지막 회차 다음부터 (FR-A33)
-- 연중 시작 시리즈에서 dtstart+1년(6월)이 아니라 마지막(12월) 다음(1월)이어야 한다.
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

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
select public.create_club('이어만들기골프','golf',null,'KR','event_first',null);
reset role;

create temporary table tmp_c as select id as club from clubs where name='이어만들기골프';
grant select on tmp_c to authenticated;
create temporary table tmp_r (k text primary key, r jsonb);
grant all on tmp_r to authenticated;

-- 6월 시작·12월 끝(7회). 예전 로직이면 다음 해가 2031-06부터, 새 로직은 12월 다음(2031-01)
select test_as_user('a1111111-1111-4111-8111-111111111111');
insert into tmp_r select 'mid', public.create_series(jsonb_build_object(
  'club_id', club,
  'rrule', 'FREQ=MONTHLY;BYDAY=3SU',
  'dtstart_local', '2030-06-01T07:30:00',
  'until_date', '2030-12-31',
  'template', jsonb_build_object('title', '하반기 월례회', 'kind', 'tournament', 'duration_min', 300)
)) from tmp_c;
reset role;
-- event_series 직접 UPDATE는 authenticated에 없음(0064와 같이 슈퍼유저 픽스처)
update event_series set season_label = '2030 하반기' where id = (select (r->>'series_id')::uuid from tmp_r where k='mid');

select is(
  (select count(*)::int from events where series_id = (select (r->>'series_id')::uuid from tmp_r where k='mid')),
  7,
  '하반기 시리즈 7회'
);
select is(
  (select to_char(max(starts_at at time zone 'Asia/Seoul'), 'YYYY-MM-DD')
   from events where series_id = (select (r->>'series_id')::uuid from tmp_r where k='mid')),
  '2030-12-15',
  '마지막 회차는 2030-12-15 (셋째 일요일)'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
insert into tmp_r select 'next', public.copy_series_next_year(
  (select (r->>'series_id')::uuid from tmp_r where k='mid'), false);
reset role;

select is(
  jsonb_array_length((select r->'event_ids' from tmp_r where k='next')),
  12,
  '이어 만들면 1년치 12회'
);
select ok(
  (select dtstart_local = '2031-01-19 07:30:00'
          and until_date = '2031-12-31'
          and season_label = '2031 하반기'
          and next_of = (select (r->>'series_id')::uuid from tmp_r where k='mid')
   from event_series where id = (select (r->>'series_id')::uuid from tmp_r where k='next')),
  '새 시작은 마지막 다음(2031-01-19), until 1년, 시즌 연도 갱신'
);
select is(
  (select to_char(min(starts_at at time zone 'Asia/Seoul'), 'YYYY-MM-DD HH24:MI')
   from events where series_id = (select (r->>'series_id')::uuid from tmp_r where k='next')),
  '2031-01-19 07:30',
  '첫 회가 6월이 아니라 1월(마지막 회차 다음)'
);
select is(
  (select to_char(max(starts_at at time zone 'Asia/Seoul'), 'YYYY-MM-DD')
   from events where series_id = (select (r->>'series_id')::uuid from tmp_r where k='next')),
  '2031-12-21',
  '1년 끝은 2031-12'
);

select * from finish();
rollback;

-- create_season 기본 시작일 = create_club 임기 starts_on (Asia/Seoul)
-- 자정~09시 KST 경계: 시각 주입(clubuptree.freeze_now), now()/current_date에 기대지 않음
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('a7200000-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','kst@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());

insert into public.profiles(id, nickname) values
 ('a7200000-0000-4000-8000-000000000001','kst');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

-- 고정: 2024-06-14 15:30 UTC = 2024-06-15 00:30 KST (자정~09시 창)
-- UTC 달력은 전날, KST 달력은 15일
select set_config('clubuptree.freeze_now', '2024-06-14 15:30:00+00', true);

select is(
  (timestamptz '2024-06-14 15:30:00+00' at time zone 'UTC')::date,
  date '2024-06-14',
  '고정 시각의 UTC 날짜는 전날(14일)'
);

select is(
  (timestamptz '2024-06-14 15:30:00+00' at time zone 'Asia/Seoul')::date,
  date '2024-06-15',
  '고정 시각의 KST 날짜는 15일 00:30'
);

select is(
  public._today_kst(),
  date '2024-06-15',
  '_today_kst는 freeze_now 기준 서울 날짜'
);

select test_as_user('a7200000-0000-4000-8000-000000000001');
select public.create_club('KST시즌클럽', 'jokgu', null, 'KR', 'event_first', null);

create temporary table tmp_kst as
select
  c.id as club_id,
  t.starts_on as term_starts
from clubs c
join club_terms t on t.club_id = c.id and t.status = 'active'
where c.name = 'KST시즌클럽';

select is(
  (select term_starts from tmp_kst),
  date '2024-06-15',
  'create_club 임기 starts_on = KST 15일'
);

create temporary table tmp_season as
select public.create_season((select club_id from tmp_kst), '경계시즌', null) as id;

select is(
  (select starts_on from seasons where id = (select id from tmp_season)),
  date '2024-06-15',
  'create_season 기본 시작일 = KST 15일'
);

select is(
  (select starts_on from seasons where id = (select id from tmp_season)),
  (select term_starts from tmp_kst),
  '시즌 기본 시작일 = 임기 starts_on (같은 KST 날짜)'
);

-- close_due_seasons: ends_on이 KST 오늘 이전이면 종료
-- service_role은 temp 테이블을 못 읽으므로 조회는 reset 뒤에
reset role;
insert into seasons (club_id, name, starts_on, ends_on)
values (
  (select club_id from tmp_kst),
  '만료경계',
  date '2024-01-01',
  date '2024-06-14'
);
set local role service_role;
select ok(
  public.close_due_seasons() >= 1,
  'close_due_seasons도 KST 오늘 기준으로 ends_on < 오늘인 시즌 종료'
);
reset role;
select ok(
  (select closed_at is not null from seasons
   where name = '만료경계' and club_id = (select club_id from tmp_kst)),
  '만료경계 시즌 closed_at 기록'
);

select * from finish();
rollback;

-- T-053: 축하 1회 · 내 성장 RPC · 클라이언트 직접 갱신 거부 (FR-C01, SCR-504)
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('b0530000-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','gr-owner@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('b0530000-0000-4000-8000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','gr-a@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('b0530000-0000-4000-8000-000000000003','00000000-0000-0000-0000-000000000000','authenticated','authenticated','gr-b@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('b0530000-0000-4000-8000-000000000004','00000000-0000-0000-0000-000000000000','authenticated','authenticated','gr-out@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());

insert into public.profiles(id, nickname, timezone) values
 ('b0530000-0000-4000-8000-000000000001','gr-owner','Asia/Seoul'),
 ('b0530000-0000-4000-8000-000000000002','gr-a','Asia/Seoul'),
 ('b0530000-0000-4000-8000-000000000003','gr-b','Asia/Seoul'),
 ('b0530000-0000-4000-8000-000000000004','gr-out','Asia/Seoul');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('b0530000-0000-4000-8000-000000000001');
select public.create_club('성장클럽','jokgu',null,'KR','event_first',null);

create temporary table tmp_club as select id from clubs where name = '성장클럽';

set local role postgres;
insert into club_members(club_id, user_id, role, status, display_name)
select (select id from tmp_club), u, 'member', 'active', n
from (values
  ('b0530000-0000-4000-8000-000000000002'::uuid, 'gr-a'),
  ('b0530000-0000-4000-8000-000000000003'::uuid, 'gr-b')
) v(u, n);

select is(
  (select celebrated_level from club_members
   where user_id = 'b0530000-0000-4000-8000-000000000002'),
  1,
  '새 회원 celebrated_level 기본값 1'
);

select throws_ok(
  $$update club_members
    set celebrated_level = 9
    where user_id = 'b0530000-0000-4000-8000-000000000002'$$,
  '23514',
  null,
  'celebrated_level은 level을 넘지 못한다'
);

select test_as_user('b0530000-0000-4000-8000-000000000002');
select throws_ok(
  format(
    $q$update club_members set celebrated_level = level
       where club_id = %L and user_id = 'b0530000-0000-4000-8000-000000000002'$q$,
    (select id from tmp_club)
  ),
  '42501',
  null,
  '클라이언트는 celebrated_level을 직접 갱신하지 못한다'
);

set local role authenticated;
select set_config('request.jwt.claim.sub', '', true);
select throws_ok(
  $$select public.get_my_growth()$$,
  'P0001',
  'UNAUTHORIZED',
  '비로그인 get_my_growth 거부'
);
select throws_ok(
  format(
    $q$select public.ack_level_celebration(%L)$q$,
    (select id from tmp_club)
  ),
  'P0001',
  'UNAUTHORIZED',
  '비로그인 ack_level_celebration 거부'
);

select test_as_user('b0530000-0000-4000-8000-000000000004');
select ok(
  not exists (
    select 1
    from jsonb_array_elements(public.get_my_growth()) elem
    where elem->>'club_id' = (select id::text from tmp_club)
  ),
  '다른 클럽 사람은 이 클럽 성장을 보지 못한다'
);
select throws_ok(
  format(
    $q$select public.ack_level_celebration(%L)$q$,
    (select id from tmp_club)
  ),
  '42501',
  'FORBIDDEN',
  '다른 클럽 회원은 축하 확인 거부'
);

select test_as_user('b0530000-0000-4000-8000-000000000002');
select is(
  (
    select (elem->>'pending')::boolean
    from jsonb_array_elements(public.get_my_growth()) elem
    where elem->>'club_id' = (select id::text from tmp_club)
  ),
  false,
  '아직 오르지 않으면 축하가 없다'
);

set local role postgres;
update club_members
set level = 3, xp = 250
where club_id = (select id from tmp_club)
  and user_id = 'b0530000-0000-4000-8000-000000000002';

select test_as_user('b0530000-0000-4000-8000-000000000003');
select public.ack_level_celebration((select id from tmp_club));
select is(
  (select celebrated_level from club_members
   where user_id = 'b0530000-0000-4000-8000-000000000002'),
  1,
  '다른 회원의 확인은 내 축하를 지우지 않는다'
);

select test_as_user('b0530000-0000-4000-8000-000000000002');
select is(
  (
    select (elem->>'pending')::boolean
    from jsonb_array_elements(public.get_my_growth()) elem
    where elem->>'club_id' = (select id::text from tmp_club)
  ),
  true,
  '레벨이 확인한 레벨보다 높으면 축하 1건'
);

select public.ack_level_celebration((select id from tmp_club));
select is(
  (select celebrated_level from club_members
   where user_id = 'b0530000-0000-4000-8000-000000000002'),
  3,
  '확인하면 현재 레벨까지 한 번에 기록'
);
select is(
  (
    select (elem->>'pending')::boolean
    from jsonb_array_elements(public.get_my_growth()) elem
    where elem->>'club_id' = (select id::text from tmp_club)
  ),
  false,
  '확인 뒤에는 같은 레벨 축하가 다시 없다'
);

select public.ack_level_celebration((select id from tmp_club));
select is(
  (select celebrated_level from club_members
   where user_id = 'b0530000-0000-4000-8000-000000000002'),
  3,
  '이미 확인한 레벨을 다시 확인해도 그대로'
);

set local role postgres;
update club_members
set level = 5, xp = 700
where club_id = (select id from tmp_club)
  and user_id = 'b0530000-0000-4000-8000-000000000002';

select test_as_user('b0530000-0000-4000-8000-000000000002');
select public.ack_level_celebration((select id from tmp_club));
select is(
  (select celebrated_level from club_members
   where user_id = 'b0530000-0000-4000-8000-000000000002'),
  5,
  '여러 레벨을 건너뛰어도 최종 레벨 한 번만 확인'
);

-- 기록·배지 (경기 확정 트리거는 XP를 또 올리므로 끈다)
set local role postgres;
alter table public.matches disable trigger matches_on_insert_after;

insert into events (id, club_id, title, starts_at, created_by)
values (
  'e0530000-0000-4000-8000-000000000001',
  (select id from tmp_club),
  '성장 정모',
  now(),
  'b0530000-0000-4000-8000-000000000001'
);
insert into attendance (event_id, user_id, method, checked_by)
values (
  'e0530000-0000-4000-8000-000000000001',
  'b0530000-0000-4000-8000-000000000002',
  'admin',
  'b0530000-0000-4000-8000-000000000001'
);
insert into matches (id, club_id, sport, played_at, status, entered_by, confirmed_at)
values (
  'c0530000-0000-4000-8000-000000000011',
  (select id from tmp_club),
  'jokgu',
  now(),
  'confirmed',
  'b0530000-0000-4000-8000-000000000001',
  now()
);
insert into match_participants (match_id, user_id, side, result)
values (
  'c0530000-0000-4000-8000-000000000011',
  'b0530000-0000-4000-8000-000000000002',
  1,
  1
);
select public.try_award_badge(
  (select id from tmp_club),
  'b0530000-0000-4000-8000-000000000002',
  'first_match',
  false,
  'badge',
  '{}'::jsonb
);

select test_as_user('b0530000-0000-4000-8000-000000000002');
select is(
  (
    select (elem->'records'->>'attendance')::int
    from jsonb_array_elements(public.get_my_growth()) elem
    where elem->>'club_id' = (select id::text from tmp_club)
  ),
  1,
  '클럽별 출석 수'
);
select is(
  (
    select (elem->'records'->>'games')::int
    from jsonb_array_elements(public.get_my_growth()) elem
    where elem->>'club_id' = (select id::text from tmp_club)
  ),
  1,
  '클럽별 확정 경기 수'
);
select is(
  (
    select (elem->'records'->>'wins')::int
    from jsonb_array_elements(public.get_my_growth()) elem
    where elem->>'club_id' = (select id::text from tmp_club)
  ),
  1,
  '클럽별 승리 수'
);
select ok(
  exists (
    select 1
    from jsonb_array_elements(public.get_my_growth()) elem,
         jsonb_array_elements(elem->'badges') b
    where elem->>'club_id' = (select id::text from tmp_club)
      and b->>'code' = 'first_match'
  ),
  '받은 배지가 내 성장에 포함된다'
);

select * from finish();
rollback;

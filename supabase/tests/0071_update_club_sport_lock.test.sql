-- T-007c 후속: 종목 전용 데이터만 있어도 SPORT_LOCKED, 없으면 허용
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
select public.create_club('잠금골프','golf','화성시','KR','event_first',null);
reset role;

create temporary table tmp_c as select (select id from clubs where name='잠금골프') as club;
grant select on tmp_c to authenticated;
insert into club_members(club_id,user_id,role,status)
select club, 'b2222222-2222-4222-8222-222222222222'::uuid, 'member'::club_role, 'active'::member_status from tmp_c;

-- 종목 전용 데이터·경기 기록이 없으면 종목을 바꿀 수 있다
select test_as_user('a1111111-1111-4111-8111-111111111111');
select is(
  public.is_club_sport_locked((select club from tmp_c)),
  false,
  '종목 전용 데이터가 없으면 is_club_sport_locked = false'
);
select is(
  public.update_club((select club from tmp_c), '{"sport":"jokgu"}'::jsonb)->>'sport',
  'jokgu',
  '종목 전용 데이터가 없으면 종목을 바꿀 수 있다'
);

-- 다시 골프로 돌린 뒤, 경기 기록 없이 핸디 정책만 넣으면 잠긴다
select is(
  public.update_club((select club from tmp_c), '{"sport":"golf"}'::jsonb)->>'sport',
  'golf',
  '잠금 데이터가 없으면 다시 골프로 바꿀 수 있다'
);
select public.upsert_handicap_policy(jsonb_build_object(
  'club_id', (select club from tmp_c),
  'name', '기본 핸디',
  'base', 'club_screen',
  'combine', 'sum',
  'is_default', true
));
reset role;

select ok(
  (select count(*) = 0 from matches where club_id = (select club from tmp_c)),
  '이 클럽에는 경기 기록이 없다'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
select throws_ok(
  $$select public.update_club((select club from tmp_c), '{"sport":"jokgu"}'::jsonb)$$,
  'P0001', 'SPORT_LOCKED',
  '경기 기록 없이 핸디 정책만 있어도 종목 변경을 거부한다'
);
select is(
  public.is_club_sport_locked((select club from tmp_c)),
  true,
  '핸디 정책이 있으면 is_club_sport_locked = true'
);
reset role;

select * from finish();
rollback;

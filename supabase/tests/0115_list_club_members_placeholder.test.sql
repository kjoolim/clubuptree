-- 0115: list_club_members가 명부 회원을 포함하고 is_placeholder를 돌려준다
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('a1150000-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','o115@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
  ('b1150000-0000-4000-8000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','m115@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
  ('c1150000-0000-4000-8000-000000000003','00000000-0000-0000-0000-000000000000','authenticated','authenticated','x115@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
  ('d1150000-0000-4000-8000-000000000004','00000000-0000-0000-0000-000000000000','authenticated','authenticated','p115@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());

insert into public.profiles(id, nickname, is_placeholder) values
  ('a1150000-0000-4000-8000-000000000001','운영115', false),
  ('b1150000-0000-4000-8000-000000000002','회원115', false),
  ('c1150000-0000-4000-8000-000000000003','바깥115', false),
  ('d1150000-0000-4000-8000-000000000004','명부115', true);

create or replace function test_as_user_115(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user_115('a1150000-0000-4000-8000-000000000001');
select public.create_club('회원표시115','golf',null,'KR','event_first',null);

reset role;
insert into public.club_members (club_id, user_id, role, status, display_name, joined_at)
values
  ((select id from public.clubs where name = '회원표시115'), 'b1150000-0000-4000-8000-000000000002', 'member', 'active', '회원115', now()),
  ((select id from public.clubs where name = '회원표시115'), 'd1150000-0000-4000-8000-000000000004', 'member', 'active', '명부115', now());

select test_as_user_115('b1150000-0000-4000-8000-000000000002');
select is(
  jsonb_array_length(public.list_club_members((select id from public.clubs where name = '회원표시115'))),
  3,
  '일반 회원도 명부를 포함한 활성 회원 전체를 본다'
);
select is(
  (
    select e->>'is_placeholder'
    from jsonb_array_elements(public.list_club_members((select id from public.clubs where name = '회원표시115'))) e
    where e->>'name' = '명부115'
  ),
  'true',
  '명부 회원은 is_placeholder true'
);
select is(
  (
    select e->>'is_placeholder'
    from jsonb_array_elements(public.list_club_members((select id from public.clubs where name = '회원표시115'))) e
    where e->>'name' = '회원115'
  ),
  'false',
  '앱 가입 회원은 is_placeholder false'
);

select test_as_user_115('c1150000-0000-4000-8000-000000000003');
select throws_ok(
  $$select public.list_club_members((select id from public.clubs where name = '회원표시115'))$$,
  'P0001', 'FORBIDDEN',
  '다른 클럽 사람은 회원 목록을 못 본다'
);

select ok(
  has_function_privilege('authenticated', 'public.list_club_members(uuid)', 'EXECUTE'),
  'authenticated list_club_members'
);
select ok(
  not has_function_privilege('anon', 'public.list_club_members(uuid)', 'EXECUTE'),
  'anon은 list_club_members를 못 부른다'
);

select * from finish();
rollback;

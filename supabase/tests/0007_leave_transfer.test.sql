-- T-017 pgTAP: TC-DB-INV-10·11
begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('a1111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','o@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('b2222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','a@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());
insert into public.profiles(id,nickname) values
 ('a1111111-1111-4111-8111-111111111111','o'),
 ('b2222222-2222-4222-8222-222222222222','a');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.create_club('탈퇴클럽','jokgu',null,'KR','event_first',null);
-- fixture insert는 RLS 우회를 위해 role 리셋
reset role;
insert into club_members(club_id,user_id,role,status)
select id,'b2222222-2222-4222-8222-222222222222','admin','active' from clubs where name='탈퇴클럽';

select test_as_user('a1111111-1111-4111-8111-111111111111');
select throws_ok(
  $$select public.leave_club((select id from clubs where name='탈퇴클럽'))$$,
  'P0001','OWNER_MUST_TRANSFER','TC-DB-INV-10 Owner 나가기 거부'
);

select test_as_user('b2222222-2222-4222-8222-222222222222');
select throws_ok(
  $$select public.remove_member((select id from clubs where name='탈퇴클럽'),'a1111111-1111-4111-8111-111111111111','사유',false)$$,
  'P0001','FORBIDDEN','TC-DB-INV-11 Owner 강퇴 거부'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
select lives_ok(
  $$select public.transfer_ownership((select id from clubs where name='탈퇴클럽'),'b2222222-2222-4222-8222-222222222222')$$,
  'Owner 넘기기 성공'
);
reset role;
select is(
  (select role::text from club_members where user_id='a1111111-1111-4111-8111-111111111111'),
  'admin',
  'TC-DB-INV-10 이전 Owner는 admin'
);
select is(
  (select role::text from club_members where user_id='b2222222-2222-4222-8222-222222222222'),
  'owner',
  'TC-DB-INV-10 새 Owner'
);

select * from finish();
rollback;

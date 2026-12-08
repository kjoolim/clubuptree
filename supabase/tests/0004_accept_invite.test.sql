-- T-014: TC-DB-INV-04·08·09·13
begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('a1111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','o@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('b2222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','m@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('c3333333-3333-4333-8333-333333333333','00000000-0000-0000-0000-000000000000','authenticated','authenticated','l@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('d4444444-4444-4444-8444-444444444444','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ban@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());
insert into public.profiles(id,nickname) values
 ('a1111111-1111-4111-8111-111111111111','o'),
 ('b2222222-2222-4222-8222-222222222222','m'),
 ('c3333333-3333-4333-8333-333333333333','l'),
 ('d4444444-4444-4444-8444-444444444444','ban');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.create_club('가입클럽','jokgu',null,'KR','event_first',null);
update public.club_settings set join_mode='auto' where club_id=(select id from clubs where name='가입클럽');

-- 초대 코드는 운영진 세션에서 확보 (비회원은 invites RLS로 조회 불가)
create temporary table tmp_codes (label text primary key, code char(6));
insert into tmp_codes
select 'auto', (public.create_invite((select id from clubs where name='가입클럽')))->>'code';

select test_as_user('b2222222-2222-4222-8222-222222222222');
select is(
  (public.accept_invite((select code from tmp_codes where label='auto')))->>'status',
  'active',
  'TC-DB-INV-04 자동가입 active'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
update public.club_settings set join_mode='approval' where club_id=(select id from clubs where name='가입클럽');
insert into tmp_codes
select 'rejoin', (public.create_invite((select id from clubs where name='가입클럽')))->>'code';

reset role;
insert into club_members(club_id,user_id,role,status,xp,level)
select id,'c3333333-3333-4333-8333-333333333333','member','left',42,3 from clubs where name='가입클럽';

select test_as_user('c3333333-3333-4333-8333-333333333333');
select is(
  (public.accept_invite((select code from tmp_codes where label='rejoin')))->>'restored',
  'true',
  'TC-DB-INV-08 restored'
);
select is(
  (select xp from club_members where user_id='c3333333-3333-4333-8333-333333333333'),
  42::bigint,
  'xp 유지'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
reset role;
insert into club_members(club_id,user_id,role,status,rejoin_blocked)
select id,'d4444444-4444-4444-8444-444444444444','member','banned',true from clubs where name='가입클럽';
select test_as_user('a1111111-1111-4111-8111-111111111111');
insert into tmp_codes
select 'ban', (public.create_invite((select id from clubs where name='가입클럽')))->>'code';

select test_as_user('d4444444-4444-4444-8444-444444444444');
select throws_ok(
  $$select public.accept_invite((select code from tmp_codes where label='ban'))$$,
  'P0001',
  'REJOIN_BLOCKED',
  'TC-DB-INV-09'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
insert into tmp_codes
select 'idem', (public.create_invite((select id from clubs where name='가입클럽')))->>'code';
select test_as_user('b2222222-2222-4222-8222-222222222222');
select is(
  (public.accept_invite((select code from tmp_codes where label='idem')))->>'status',
  'active',
  'TC-DB-INV-13 멱등'
);

select * from finish();
rollback;

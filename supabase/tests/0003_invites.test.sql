-- T-012 pgTAP: 초대 권한 정책 2종 (TC-DB-INV-01·02)
begin;

create extension if not exists pgtap with schema extensions;

select plan(4);

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
  ('a1111111-1111-4111-8111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'own@ex.com', crypt('pw', gen_salt('bf')), now(), '{"provider":"email"}'::jsonb, '{}'::jsonb, now(), now()),
  ('b2222222-2222-4222-8222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'mem@ex.com', crypt('pw', gen_salt('bf')), now(), '{"provider":"email"}'::jsonb, '{}'::jsonb, now(), now());

insert into public.profiles (id, nickname) values
  ('a1111111-1111-4111-8111-111111111111', 'owner'),
  ('b2222222-2222-4222-8222-222222222222', 'member');

create or replace function test_as_user(p_uid uuid)
returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end;
$$;

select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.create_club('초대클럽', 'jokgu', null, 'KR', 'event_first', null);
select public.update_club_settings(
  (select id from public.clubs where name = '초대클럽'),
  '{"invite_policy":"admins_only"}'::jsonb
);

reset role;
insert into public.club_members (club_id, user_id, role, status)
select id, 'b2222222-2222-4222-8222-222222222222', 'member', 'active'
from public.clubs where name = '초대클럽';

-- TC-DB-INV-01
select test_as_user('b2222222-2222-4222-8222-222222222222');
select throws_ok(
  $$select public.create_invite((select id from public.clubs where name = '초대클럽'))$$,
  'P0001',
  'FORBIDDEN',
  'TC-DB-INV-01 invite_policy=admins_only 회원 거부'
);

-- TC-DB-INV-02
select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.update_club_settings(
  (select id from public.clubs where name = '초대클럽'),
  '{"invite_policy":"all_members"}'::jsonb
);

select test_as_user('b2222222-2222-4222-8222-222222222222');
select lives_ok(
  $$select public.create_invite((select id from public.clubs where name = '초대클럽'))$$,
  'TC-DB-INV-02 invite_policy=all_members 회원 허용'
);

select is(
  (select created_by from public.invites
    where club_id = (select id from public.clubs where name = '초대클럽')
    order by created_at desc limit 1),
  'b2222222-2222-4222-8222-222222222222'::uuid,
  'created_by 기록'
);

select ok(
  (select code ~ '^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{6}$' from public.invites
    where club_id = (select id from public.clubs where name = '초대클럽')
    order by created_at desc limit 1),
  '6자리 혼동문자 제외 코드'
);

select * from finish();
rollback;

-- T-004 pgTAP: 다른 클럽 차단 · 운영진 쓰기 · 초대 권한 2종
begin;

create extension if not exists pgtap with schema extensions;

select plan(12);

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'owner-a@example.com', crypt('pw', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  ('22222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'member-a@example.com', crypt('pw', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  ('33333333-3333-3333-3333-333333333333', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'outsider@example.com', crypt('pw', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now());

insert into public.profiles (id, nickname) values
  ('11111111-1111-1111-1111-111111111111', 'owner_a'),
  ('22222222-2222-2222-2222-222222222222', 'member_a'),
  ('33333333-3333-3333-3333-333333333333', 'outsider');

insert into public.clubs (id, name, sport, created_by) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '클럽A', 'jokgu', '11111111-1111-1111-1111-111111111111'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '클럽B', 'golf', '33333333-3333-3333-3333-333333333333');

insert into public.club_settings (club_id, invite_policy, auto_confirm_hours) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'admins_only', 48),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'admins_only', 48);

insert into public.club_members (club_id, user_id, role, status) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 'owner', 'active'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '22222222-2222-2222-2222-222222222222', 'member', 'active'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '33333333-3333-3333-3333-333333333333', 'owner', 'active');

create or replace function test_as_user(p_uid uuid)
returns void
language plpgsql
as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end;
$$;

-- 1~2. 다른 클럽 차단
select test_as_user('33333333-3333-3333-3333-333333333333');
select is(
  (select count(*)::int from public.clubs where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
  0,
  '다른 클럽 회원은 clubs를 읽지 못한다'
);
select is(
  (select count(*)::int from public.club_settings where club_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
  0,
  '다른 클럽 회원은 club_settings를 읽지 못한다'
);

-- 3. 같은 클럽 회원 읽기
select test_as_user('22222222-2222-2222-2222-222222222222');
select is(
  (select count(*)::int from public.clubs where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
  1,
  '같은 클럽 회원은 clubs를 읽는다'
);

-- 4. 일반 회원 운영진 쓰기 거부 (settings)
update public.club_settings
set auto_confirm_hours = 1
where club_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
select is(
  (select auto_confirm_hours from public.club_settings where club_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
  48,
  '일반 회원은 club_settings를 수정하지 못한다'
);

-- 5. 일반 회원 invites insert 거부
select throws_ok(
  $$insert into public.invites (club_id, code, created_by)
    values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'ABC123', '22222222-2222-2222-2222-222222222222')$$,
  '42501',
  null,
  '일반 회원은 invites를 만들지 못한다'
);

-- 6. 운영진 invites 작성
select test_as_user('11111111-1111-1111-1111-111111111111');
select lives_ok(
  $$insert into public.invites (club_id, code, created_by)
    values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'ADMIN1', '11111111-1111-1111-1111-111111111111')$$,
  '운영진은 invites를 만든다'
);

-- 7~8. 초대 권한 admins_only
select is(
  public.can_invite('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
  true,
  'admins_only: 운영진 can_invite = true'
);
select test_as_user('22222222-2222-2222-2222-222222222222');
select is(
  public.can_invite('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
  false,
  'admins_only: 일반 회원 can_invite = false'
);

-- 9~10. 초대 권한 all_members
set local role postgres;
update public.club_settings
set invite_policy = 'all_members'
where club_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

select test_as_user('22222222-2222-2222-2222-222222222222');
select is(
  public.can_invite('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
  true,
  'all_members: 일반 회원 can_invite = true'
);
select test_as_user('33333333-3333-3333-3333-333333333333');
select is(
  public.can_invite('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
  false,
  'all_members: 다른 클럽 회원 can_invite = false'
);

-- 11. P9 다른 클럽 club_members 차단
select is(
  (select count(*)::int from public.club_members where club_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
  0,
  '다른 클럽 회원은 club_members를 읽지 못한다'
);

-- 12. 본인 display_name 수정
select test_as_user('22222222-2222-2222-2222-222222222222');
select lives_ok(
  $$update public.club_members
    set display_name = '표시이름'
    where club_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
      and user_id = '22222222-2222-2222-2222-222222222222'$$,
  '본인은 display_name을 수정할 수 있다'
);

select * from finish();
rollback;

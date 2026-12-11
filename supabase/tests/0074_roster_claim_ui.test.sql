-- T-019a: list_roster_members · preview_roster_claim · create_roster_link 클럽 소속 검사
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('a1111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','owner@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
  ('b2222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','member@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
  ('c3333333-3333-4333-8333-333333333333','00000000-0000-0000-0000-000000000000','authenticated','authenticated','other@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
  ('d4444444-4444-4444-8444-444444444444','00000000-0000-0000-0000-000000000000','authenticated','authenticated','claim@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
  -- 명부 자리 계정: roster-add와 같이 auth.users 행은 있지만 로그인 수단은 없다
  ('e5555555-5555-4555-8555-555555555555','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ph@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());

insert into public.profiles(id, nickname, is_placeholder) values
  ('a1111111-1111-4111-8111-111111111111','운영자', false),
  ('b2222222-2222-4222-8222-222222222222','일반', false),
  ('c3333333-3333-4333-8333-333333333333','다른클럽', false),
  ('d4444444-4444-4444-8444-444444444444','연결할사람', false),
  ('e5555555-5555-4555-8555-555555555555','권명부', true);

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.create_club('명부클럽','golf',null,'KR','event_first',null);
select public.create_club('다른클럽','jokgu',null,'KR','event_first',null);

reset role;
update public.profiles
set placeholder_club_id = (select id from public.clubs where name = '명부클럽')
where id = 'e5555555-5555-4555-8555-555555555555';

insert into public.club_members (club_id, user_id, role, status, display_name, joined_at)
values (
  (select id from public.clubs where name = '명부클럽'),
  'b2222222-2222-4222-8222-222222222222',
  'member', 'active', null,
  timestamptz '2026-01-01 00:00:00+00'
);

insert into public.club_members (club_id, user_id, role, status, display_name, joined_at)
values (
  (select id from public.clubs where name = '명부클럽'),
  'e5555555-5555-4555-8555-555555555555',
  'member', 'active', '권명부',
  timestamptz '2026-02-01 00:00:00+00'
);

insert into public.member_private (club_id, user_id, birth_year, gender, joined_year, updated_by, updated_at)
values (
  (select id from public.clubs where name = '명부클럽'),
  'e5555555-5555-4555-8555-555555555555',
  1962, 'male', 2010,
  'a1111111-1111-4111-8111-111111111111',
  timestamptz '2026-02-01 00:00:00+00'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
select is(
  (public.list_roster_members((select id from public.clubs where name = '명부클럽'))->0->>'name'),
  '권명부',
  '운영진은 명부 회원 이름을 본다'
);
select is(
  (public.list_roster_members((select id from public.clubs where name = '명부클럽'))->0->>'birth_year'),
  '1962',
  '운영진은 개인 항목 출생연도를 본다'
);
select is(
  jsonb_array_length(public.list_roster_members((select id from public.clubs where name = '명부클럽'))),
  1,
  '일반 계정은 명부 목록에 안 나온다'
);

select test_as_user('b2222222-2222-4222-8222-222222222222');
select throws_ok(
  $$select public.list_roster_members((select id from public.clubs where name = '명부클럽'))$$,
  'P0001', 'FORBIDDEN',
  '일반 회원은 명부 목록을 못 본다'
);

select test_as_user('c3333333-3333-4333-8333-333333333333');
select throws_ok(
  $$select public.list_roster_members((select id from public.clubs where name = '명부클럽'))$$,
  'P0001', 'FORBIDDEN',
  '다른 클럽 Owner도 못 본다'
);

-- 고정 만료 시각으로 링크를 넣고 preview (now()에 기대지 않음)
reset role;
insert into public.roster_links (id, club_id, placeholder_id, token_hash, expires_at, created_by)
values (
  'f6666666-6666-4666-8666-666666666666',
  (select id from public.clubs where name = '명부클럽'),
  'e5555555-5555-4555-8555-555555555555',
  encode(extensions.digest('fixed-claim-token-aaaaaaaa', 'sha256'), 'hex'),
  timestamptz '2099-01-01 00:00:00+00',
  'a1111111-1111-4111-8111-111111111111'
);

select is(
  (public.preview_roster_claim('fixed-claim-token-aaaaaaaa')->>'member_name'),
  '권명부',
  '미리보기는 명부 표시 이름을 돌려준다'
);
select is(
  (public.preview_roster_claim('fixed-claim-token-aaaaaaaa')->>'club_name'),
  '명부클럽',
  '미리보기는 클럽 이름을 돌려준다'
);
select is(
  ((public.preview_roster_claim('fixed-claim-token-aaaaaaaa')->>'expires_at')::timestamptz),
  timestamptz '2099-01-01 00:00:00+00',
  '미리보기 만료 시각은 넣은 값 그대로다'
);

select throws_ok(
  $$select public.preview_roster_claim('wrong-token')$$,
  'P0001', 'ROSTER_CLAIM_INVALID',
  '잘못된 토큰은 거부한다'
);

select * from finish();
rollback;

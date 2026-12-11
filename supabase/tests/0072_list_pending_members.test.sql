-- T-014a: list_pending_members — 운영진만, 대기 줄·이름·메시지, 일반 회원·타 클럽 거부
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('a1111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','owner@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
  ('b2222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','member@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
  ('c3333333-3333-4333-8333-333333333333','00000000-0000-0000-0000-000000000000','authenticated','authenticated','pend@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
  ('d4444444-4444-4444-8444-444444444444','00000000-0000-0000-0000-000000000000','authenticated','authenticated','other@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());

insert into public.profiles(id, nickname) values
  ('a1111111-1111-4111-8111-111111111111','운영자'),
  ('b2222222-2222-4222-8222-222222222222','일반'),
  ('c3333333-3333-4333-8333-333333333333','대기자'),
  ('d4444444-4444-4444-8444-444444444444','다른클럽');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.create_club('승인클럽','jokgu',null,'KR','event_first',null);
select public.create_club('다른클럽','golf',null,'KR','event_first',null);

-- 고정 시각(테스트는 now()에 기대지 않음)
reset role;
insert into public.club_members (club_id, user_id, role, status, display_name, join_message, joined_at)
values (
  (select id from public.clubs where name = '승인클럽'),
  'b2222222-2222-4222-8222-222222222222',
  'member', 'active', null, null,
  timestamptz '2026-01-01 00:00:00+00'
);
insert into public.club_members (club_id, user_id, role, status, display_name, join_message, joined_at)
values (
  (select id from public.clubs where name = '승인클럽'),
  'c3333333-3333-4333-8333-333333333333',
  'member', 'pending', '김대기', '평일 저녁에 나가고 싶어요',
  timestamptz '2026-06-01 03:00:00+00'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
select is(
  (public.list_pending_members((select id from public.clubs where name = '승인클럽'))->0->>'name'),
  '김대기',
  '운영진은 대기 회원 표시 이름을 본다'
);
select is(
  (public.list_pending_members((select id from public.clubs where name = '승인클럽'))->0->>'join_message'),
  '평일 저녁에 나가고 싶어요',
  '운영진은 가입 메시지를 본다'
);
select is(
  ((public.list_pending_members((select id from public.clubs where name = '승인클럽'))->0->>'requested_at')::timestamptz),
  timestamptz '2026-06-01 03:00:00+00',
  '신청 시각은 넣은 값 그대로다'
);

select test_as_user('b2222222-2222-4222-8222-222222222222');
select throws_ok(
  $$select public.list_pending_members((select id from public.clubs where name = '승인클럽'))$$,
  'P0001', 'FORBIDDEN',
  '일반 회원은 대기 목록을 못 본다'
);

select test_as_user('d4444444-4444-4444-8444-444444444444');
select throws_ok(
  $$select public.list_pending_members((select id from public.clubs where name = '승인클럽'))$$,
  'P0001', 'FORBIDDEN',
  '다른 클럽 Owner도 못 본다'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
select is(
  public.list_pending_members((select id from public.clubs where name = '다른클럽'))::text,
  '[]',
  '대기 없으면 빈 배열'
);

select * from finish();
rollback;

-- SCR-005a: list_club_switch_cards — 내 클럽 카드·다음 일정·미응답·가입 대기(운영진만)
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('a1111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','owner@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
  ('b2222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','member@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
  ('c3333333-3333-4333-8333-333333333333','00000000-0000-0000-0000-000000000000','authenticated','authenticated','pend@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());

insert into public.profiles(id, nickname) values
  ('a1111111-1111-4111-8111-111111111111','운영자'),
  ('b2222222-2222-4222-8222-222222222222','일반'),
  ('c3333333-3333-4333-8333-333333333333','대기자');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.create_club('전환골프','golf',null,'KR','event_first',null);
select public.create_club('전환족구','jokgu',null,'KR','event_first',null);

reset role;
insert into public.club_members (club_id, user_id, role, status, joined_at)
values (
  (select id from public.clubs where name = '전환족구'),
  'b2222222-2222-4222-8222-222222222222',
  'member', 'active', timestamptz '2026-01-01 00:00:00+00'
);
insert into public.club_members (club_id, user_id, role, status, display_name, join_message, joined_at)
values (
  (select id from public.clubs where name = '전환골프'),
  'c3333333-3333-4333-8333-333333333333',
  'member', 'pending', '김대기', '가입하고 싶어요',
  timestamptz '2026-06-01 03:00:00+00'
);

-- 다음 일정·미응답용 이벤트 (고정 시각)
insert into public.events (
  id, club_id, kind, title, starts_at, ends_at, place_name, created_by
) values (
  'e1111111-1111-4111-8111-111111111111',
  (select id from public.clubs where name = '전환족구'),
  'regular',
  '토요일 정기',
  timestamptz '2099-06-14 06:00:00+00',
  timestamptz '2099-06-14 09:00:00+00',
  '족구장 A',
  'a1111111-1111-4111-8111-111111111111'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
select is(
  (select count(*)::int from jsonb_array_elements(public.list_club_switch_cards())),
  2,
  '운영자는 가입한 클럽 2개를 본다'
);

select is(
  (
    select x->>'name'
    from jsonb_array_elements(public.list_club_switch_cards()) x
    where x->>'name' = '전환족구'
  ),
  '전환족구',
  '클럽 이름이 들어 있다'
);

select is(
  (
    select x->'next_event'->>'title'
    from jsonb_array_elements(public.list_club_switch_cards()) x
    where x->>'name' = '전환족구'
  ),
  '토요일 정기',
  '다음 일정 제목이 들어 있다'
);

select is(
  (
    select (x->>'unanswered_event_count')::int
    from jsonb_array_elements(public.list_club_switch_cards()) x
    where x->>'name' = '전환족구'
  ),
  1,
  '미응답 일정이 1건이다'
);

select is(
  (
    select (x->>'pending_join_count')::int
    from jsonb_array_elements(public.list_club_switch_cards()) x
    where x->>'name' = '전환골프'
  ),
  1,
  '운영진은 가입 신청 수를 본다'
);

-- 일반 회원이 응답하면 미응답이 0이 되고, 가입 신청은 0
select test_as_user('b2222222-2222-4222-8222-222222222222');
select public.rsvp(
  'e1111111-1111-4111-8111-111111111111'::uuid,
  'going',
  'idem-switch-1'
);

select is(
  (
    select (x->>'unanswered_event_count')::int
    from jsonb_array_elements(public.list_club_switch_cards()) x
    where x->>'name' = '전환족구'
  ),
  0,
  '응답한 뒤에는 미응답이 0이다'
);

select is(
  (
    select (x->>'pending_join_count')::int
    from jsonb_array_elements(public.list_club_switch_cards()) x
    where x->>'name' = '전환족구'
  ),
  0,
  '일반 회원은 가입 신청 수가 0이다'
);

reset role;
select set_config('request.jwt.claim.sub', '', true);
select throws_ok(
  $$select public.list_club_switch_cards()$$,
  'P0001',
  'NOT_AUTHENTICATED',
  '비로그인은 못 부른다'
);

select * from finish();
rollback;

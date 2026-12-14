-- CLU-162: set_member_rsvp — 권한·클럽 격리·정원 대기·명부·알림
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select x.id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', x.email,
       crypt('pw', gen_salt('bf')), now(), '{"provider":"email"}'::jsonb, '{}'::jsonb, now(), now()
from (values
  ('a1111111-1111-4111-8111-111111111111'::uuid, 'owner@ex.com'),
  ('b2222222-2222-4222-8222-222222222222'::uuid, 'member@ex.com'),
  ('c3333333-3333-4333-8333-333333333333'::uuid, 'facil@ex.com'),
  ('d4444444-4444-4444-8444-444444444444'::uuid, 'other@ex.com'),
  ('e5555555-5555-4555-8555-555555555555'::uuid, 'roster@ex.com'),
  ('f6666666-6666-4666-8666-666666666666'::uuid, 'm2@ex.com')
) as x(id, email);

insert into public.profiles(id, nickname, is_placeholder) values
 ('a1111111-1111-4111-8111-111111111111','owner', false),
 ('b2222222-2222-4222-8222-222222222222','member', false),
 ('c3333333-3333-4333-8333-333333333333','facil', false),
 ('d4444444-4444-4444-8444-444444444444','other', false),
 ('e5555555-5555-4555-8555-555555555555','roster', true),
 ('f6666666-6666-4666-8666-666666666666','m2', false);

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

-- 클럽 A
select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.create_club('대리응답클럽', 'jokgu', null, 'KR', 'event_first', null);
create temporary table tmp_club as select id as club_id from clubs where name = '대리응답클럽';

reset role;
insert into club_members(club_id, user_id, role, status)
select club_id, uid, 'member', 'active'
from tmp_club, (values
  ('b2222222-2222-4222-8222-222222222222'::uuid),
  ('c3333333-3333-4333-8333-333333333333'::uuid),
  ('e5555555-5555-4555-8555-555555555555'::uuid),
  ('f6666666-6666-4666-8666-666666666666'::uuid)
) u(uid);

-- 다른 클럽 (차단용)
select test_as_user('d4444444-4444-4444-8444-444444444444');
select public.create_club('다른클럽', 'jokgu', null, 'KR', 'event_first', null);

select test_as_user('a1111111-1111-4111-8111-111111111111');
create temporary table tmp_event(event_id uuid);
insert into tmp_event
select public.upsert_event(jsonb_build_object(
  'club_id', (select club_id from tmp_club),
  'title', '정원1 정기',
  'starts_at', now() + interval '2 days',
  'capacity', 1,
  'rsvp_deadline', now() + interval '1 day'
));

-- 진행자 지정
reset role;
insert into event_facilitators(event_id, user_id)
values (
  (select event_id from tmp_event),
  'c3333333-3333-4333-8333-333333333333'
);

-- 1) 일반 회원은 거부
select test_as_user('b2222222-2222-4222-8222-222222222222');
select throws_ok(
  format(
    $q$select public.set_member_rsvp(%L::uuid, %L::uuid, 'going')$q$,
    (select event_id from tmp_event),
    'f6666666-6666-4666-8666-666666666666'
  ),
  'P0001',
  'FORBIDDEN',
  '일반 회원은 set_member_rsvp 불가'
);

-- 2) 다른 클럽 Owner 거부
select test_as_user('d4444444-4444-4444-8444-444444444444');
select throws_ok(
  format(
    $q$select public.set_member_rsvp(%L::uuid, %L::uuid, 'going')$q$,
    (select event_id from tmp_event),
    'b2222222-2222-4222-8222-222222222222'
  ),
  'P0001',
  'FORBIDDEN',
  '다른 클럽 운영진은 차단'
);

-- 3) Owner가 회원 참석 설정
select test_as_user('a1111111-1111-4111-8111-111111111111');
select is(
  (public.set_member_rsvp(
    (select event_id from tmp_event),
    'b2222222-2222-4222-8222-222222222222',
    'going'
  ))->>'status',
  'going',
  '운영진이 회원 참석으로 설정'
);

select is(
  (select set_by_admin from event_rsvps
    where event_id = (select event_id from tmp_event)
      and user_id = 'b2222222-2222-4222-8222-222222222222'),
  true,
  'set_by_admin=true 기록'
);

select is(
  (select set_by from event_rsvps
    where event_id = (select event_id from tmp_event)
      and user_id = 'b2222222-2222-4222-8222-222222222222'),
  'a1111111-1111-4111-8111-111111111111'::uuid,
  'set_by에 운영자 기록'
);

-- 4) 가입 회원에게 알림 (notifications RLS는 본인만 → reset role)
reset role;
select isnt(
  (
    select id from notifications
    where user_id = 'b2222222-2222-4222-8222-222222222222'
      and key = 'event.rsvp_set_by_admin'
    limit 1
  ),
  null,
  '가입 회원에게 운영자 변경 알림'
);
select test_as_user('a1111111-1111-4111-8111-111111111111');

-- 5) 정원 초과 → 대기
select is(
  (public.set_member_rsvp(
    (select event_id from tmp_event),
    'f6666666-6666-4666-8666-666666666666',
    'going'
  ))->>'status',
  'waitlist',
  '정원 초과 시 대기'
);

-- 6) 진행자도 가능 + 명부 회원
select test_as_user('c3333333-3333-4333-8333-333333333333');
select is(
  (public.set_member_rsvp(
    (select event_id from tmp_event),
    'e5555555-5555-4555-8555-555555555555',
    'maybe'
  ))->>'status',
  'maybe',
  '진행자가 명부 회원 미정으로 설정'
);

reset role;
select is(
  (
    select count(*)::int from notifications
    where user_id = 'e5555555-5555-4555-8555-555555555555'
      and key = 'event.rsvp_set_by_admin'
  ),
  0,
  '명부(자리) 회원에게는 알림 없음'
);

-- 7) 명부 목록은 권한자만
select test_as_user('b2222222-2222-4222-8222-222222222222');
select throws_ok(
  format($q$select public.list_event_rsvp_roster(%L::uuid)$q$, (select event_id from tmp_event)),
  'P0001',
  'FORBIDDEN',
  '일반 회원은 list_event_rsvp_roster 불가'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
select ok(
  jsonb_array_length(public.list_event_rsvp_roster((select event_id from tmp_event))) >= 4,
  '운영진 명부에 활성 회원 포함'
);

-- 8) 알림 설정 끄면 enqueue null
select test_as_user('b2222222-2222-4222-8222-222222222222');
select public.update_notification_prefs(
  jsonb_build_object('disabled_keys', jsonb_build_array('event.rsvp_set_by_admin'))
);
select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.set_member_rsvp(
  (select event_id from tmp_event),
  'b2222222-2222-4222-8222-222222222222',
  'not_going'
);
reset role;
select is(
  (
    select count(*)::int from notifications
    where user_id = 'b2222222-2222-4222-8222-222222222222'
      and key = 'event.rsvp_set_by_admin'
      and params->>'status' = 'not_going'
  ),
  0,
  '알림 끄면 운영자 변경 알림 없음'
);

select * from finish();
rollback;

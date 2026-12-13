-- FR-A21 / SCR-404: 출석 후보에 명부 포함, 편짜기 인원은 출석 기준
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select x.id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', x.email,
       crypt('pw', gen_salt('bf')), now(), '{"provider":"email"}'::jsonb, '{}'::jsonb, now(), now()
from (values
  ('a1111111-1111-4111-8111-111111111111'::uuid, 'o@ex.com'),
  ('b2222222-2222-4222-8222-222222222222'::uuid, 'm1@ex.com'),
  ('c3333333-3333-4333-8333-333333333333'::uuid, 'm2@ex.com'),
  ('d4444444-4444-4444-8444-444444444444'::uuid, 'roster@ex.com'),
  ('e5555555-5555-4555-8555-555555555555'::uuid, 'outsider@ex.com')
) as x(id, email);

insert into public.profiles(id, nickname, is_placeholder) values
 ('a1111111-1111-4111-8111-111111111111', '운영', false),
 ('b2222222-2222-4222-8222-222222222222', '민수', false),
 ('c3333333-3333-4333-8333-333333333333', '지영', false),
 ('d4444444-4444-4444-8444-444444444444', '권명부', true),
 ('e5555555-5555-4555-8555-555555555555', '외부', false);

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.create_club('명부출석클럽', 'jokgu', null, 'KR', 'event_first', null);

create temporary table tmp_club as
select id as club_id from clubs where name = '명부출석클럽';
grant select on tmp_club to authenticated;

reset role;
update public.profiles
set placeholder_club_id = (select club_id from tmp_club)
where id = 'd4444444-4444-4444-8444-444444444444';

insert into club_members(club_id, user_id, role, status, display_name)
select club_id, uid, 'member', 'active', dn
from tmp_club, (values
  ('b2222222-2222-4222-8222-222222222222'::uuid, null::text),
  ('c3333333-3333-4333-8333-333333333333'::uuid, null::text),
  ('d4444444-4444-4444-8444-444444444444'::uuid, '권명부'::text)
) u(uid, dn);

select test_as_user('a1111111-1111-4111-8111-111111111111');
create temporary table tmp_event(event_id uuid);
insert into tmp_event
select public.upsert_event(jsonb_build_object(
  'club_id', (select club_id from tmp_club),
  'title', '명부 출석 일정',
  'kind', 'tournament',
  'starts_at', now() + interval '2 hours',
  'round_kind', 'screen'
));
grant select on tmp_event to authenticated;

-- 민수만 going. 명부·지영은 응답 없음
select test_as_user('b2222222-2222-4222-8222-222222222222');
select public.rsvp((select event_id from tmp_event), 'going', 'b-going');

-- 일반 회원은 후보 목록 거부
select test_as_user('b2222222-2222-4222-8222-222222222222');
select throws_ok(
  format($q$select public.list_attendance_candidates(%L::uuid)$q$, (select event_id from tmp_event)),
  'P0001',
  'FORBIDDEN',
  '일반 회원은 출석 후보 조회 불가'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
select is(
  (select count(*)::int from jsonb_array_elements(public.list_attendance_candidates((select event_id from tmp_event)))),
  4,
  '활성 회원 전체(운영·민수·지영·명부)가 후보'
);

select is(
  (
    select (e->>'is_placeholder')::boolean
    from jsonb_array_elements(public.list_attendance_candidates((select event_id from tmp_event))) e
    where e->>'user_id' = 'd4444444-4444-4444-8444-444444444444'
  ),
  true,
  '명부 회원 is_placeholder=true'
);

select is(
  public.list_attendance_candidates((select event_id from tmp_event))->0->>'name',
  '민수',
  '참석 응답자(민수)가 후보 목록 맨 앞'
);

-- 출석 전: 편짜기 인원은 going만
select is(
  (select count(*)::int from jsonb_array_elements(public.list_event_players((select event_id from tmp_event)))),
  1,
  '출석 전 편짜기 인원 1명(going)'
);

select ok(
  (public.list_event_players((select event_id from tmp_event))->0->>'user_id')
    = 'b2222222-2222-4222-8222-222222222222',
  '출석 전 편짜기 인원은 민수'
);

-- 명부만 출석 확정 (응답 없어도 가능)
select lives_ok(
  format(
    $q$select public.confirm_attendance(%L::uuid, array[%L::uuid])$q$,
    (select event_id from tmp_event),
    'd4444444-4444-4444-8444-444444444444'
  ),
  '명부 회원 출석 확정 가능'
);

select is(
  (select count(*)::int from jsonb_array_elements(public.list_event_players((select event_id from tmp_event)))),
  1,
  '출석 확정 후 편짜기 인원은 attendance 1명'
);

select is(
  public.list_event_players((select event_id from tmp_event))->0->>'user_id',
  'd4444444-4444-4444-8444-444444444444',
  '출석 확정 후 편짜기 인원은 명부'
);

-- 클럽 밖 사용자는 출석 확정 거부
select throws_ok(
  format(
    $q$select public.confirm_attendance(%L::uuid, array[%L::uuid])$q$,
    (select event_id from tmp_event),
    'e5555555-5555-4555-8555-555555555555'
  ),
  'P0001',
  'VALIDATION_FAILED',
  '클럽 밖 사용자는 출석 확정 불가'
);

-- 출석 기준 핸디 (명부만, 레이팅 없음 → provisional)
select results_eq(
  $$select user_id, provisional from public.list_group_handicaps((select event_id from tmp_event))$$,
  $$values ('d4444444-4444-4444-8444-444444444444'::uuid, true)$$,
  '출석 확정 후 list_group_handicaps는 출석자만'
);

-- 골프: going ∪ 출석(명단 추가 포함)
select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.create_club('골프명부클럽', 'golf', null, 'KR', 'event_first', null);

reset role;
create temporary table tmp_golf as
select id as club_id from clubs where name = '골프명부클럽';
grant select on tmp_golf to authenticated;
insert into club_members(club_id, user_id, role, status, display_name)
select club_id, uid, 'member', 'active', dn
from tmp_golf, (values
  ('b2222222-2222-4222-8222-222222222222'::uuid, null::text),
  ('c3333333-3333-4333-8333-333333333333'::uuid, null::text),
  ('d4444444-4444-4444-8444-444444444444'::uuid, '권명부'::text)
) u(uid, dn);

select test_as_user('a1111111-1111-4111-8111-111111111111');
create temporary table tmp_golf_event(event_id uuid);
insert into tmp_golf_event
select public.upsert_event(jsonb_build_object(
  'club_id', (select club_id from tmp_golf),
  'title', '골프 명부 일정',
  'kind', 'tournament',
  'starts_at', now() + interval '3 hours',
  'round_kind', 'screen'
));
grant select on tmp_golf_event to authenticated;

select test_as_user('b2222222-2222-4222-8222-222222222222');
select public.rsvp((select event_id from tmp_golf_event), 'going', 'g-going');

select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.confirm_attendance(
  (select event_id from tmp_golf_event),
  array['d4444444-4444-4444-8444-444444444444'::uuid]
);

select is(
  (select count(*)::int from jsonb_array_elements(public.list_event_players((select event_id from tmp_golf_event)))),
  2,
  '골프 출석 확정 후 편짜기 인원은 going∪attendance 2명'
);

select ok(
  (
    select array_agg(e->>'user_id' order by e->>'user_id')
    from jsonb_array_elements(public.list_event_players((select event_id from tmp_golf_event))) e
  ) = array[
    'b2222222-2222-4222-8222-222222222222',
    'd4444444-4444-4444-8444-444444444444'
  ],
  '골프 편짜기 인원은 민수(going)+명부(attendance)'
);

select results_eq(
  $$select user_id, provisional from public.list_group_handicaps((select event_id from tmp_golf_event)) order by user_id$$,
  $$values
    ('b2222222-2222-4222-8222-222222222222'::uuid, true),
    ('d4444444-4444-4444-8444-444444444444'::uuid, true)$$,
  '골프 list_group_handicaps는 going∪attendance'
);

select * from finish();
rollback;

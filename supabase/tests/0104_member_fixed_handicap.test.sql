-- CLU-174: set_member_fixed_handicap 권한·범위·종목 가드 + list_group_handicaps 수동>계산
-- 단언 14: throws×6 + lives×2 + is×1 + results_eq×2 + ok×2 + 명부(placeholder) lives×1
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select x.id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', x.email,
       crypt('pw', gen_salt('bf')), now(), '{"provider":"email"}'::jsonb, '{}'::jsonb, now(), now()
from (values
  ('a1111111-1111-4111-8111-111111111111'::uuid, 'owner@ex.com'),
  ('b2222222-2222-4222-8222-222222222222'::uuid, 'member@ex.com'),
  ('c3333333-3333-4333-8333-333333333333'::uuid, 'jokgu@ex.com'),
  ('d4444444-4444-4444-8444-444444444444'::uuid, 'other@ex.com'),
  ('e5555555-5555-4555-8555-555555555555'::uuid, 'roster@ex.com')
) as x(id, email);

insert into public.profiles(id, nickname, is_placeholder) values
 ('a1111111-1111-4111-8111-111111111111','owner', false),
 ('b2222222-2222-4222-8222-222222222222','member', false),
 ('c3333333-3333-4333-8333-333333333333','jokgu_owner', false),
 ('d4444444-4444-4444-8444-444444444444','outsider', false),
 ('e5555555-5555-4555-8555-555555555555','roster', true);

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

-- 골프 클럽
select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.create_club('핸디입력골프', 'golf', null, 'KR', 'event_first', null);
create temporary table tmp_golf as select id as club_id from clubs where name = '핸디입력골프';

reset role;
insert into club_members(club_id, user_id, role, status)
select club_id, uid, 'member', 'active'
from tmp_golf, (values
  ('b2222222-2222-4222-8222-222222222222'::uuid),
  ('e5555555-5555-4555-8555-555555555555'::uuid)
) u(uid);

update public.profiles
set placeholder_club_id = (select club_id from tmp_golf)
where id = 'e5555555-5555-4555-8555-555555555555';

insert into player_ratings(club_id, user_id, metric, value, provisional, updated_at)
select club_id, 'b2222222-2222-4222-8222-222222222222', 'handicap_screen', 18.0, false, now()
from tmp_golf;

-- 족구 클럽 (종목 가드)
select test_as_user('c3333333-3333-4333-8333-333333333333');
select public.create_club('핸디입력족구', 'jokgu', null, 'KR', 'event_first', null);
create temporary table tmp_jokgu as select id as club_id from clubs where name = '핸디입력족구';

reset role;
insert into club_members(club_id, user_id, role, status)
select club_id, 'b2222222-2222-4222-8222-222222222222', 'member', 'active' from tmp_jokgu;

-- 1) 일반 회원 FORBIDDEN
select test_as_user('b2222222-2222-4222-8222-222222222222');
select throws_ok(
  format(
    $q$select public.set_member_fixed_handicap(%L::uuid, %L::uuid, 12.5)$q$,
    (select club_id from tmp_golf),
    'b2222222-2222-4222-8222-222222222222'
  ),
  'P0001', 'FORBIDDEN',
  '일반 회원은 수동 핸디를 못 넣는다'
);

-- 2) 타 클럽 운영진 FORBIDDEN
select test_as_user('c3333333-3333-4333-8333-333333333333');
select throws_ok(
  format(
    $q$select public.set_member_fixed_handicap(%L::uuid, %L::uuid, 12.5)$q$,
    (select club_id from tmp_golf),
    'b2222222-2222-4222-8222-222222222222'
  ),
  'P0001', 'FORBIDDEN',
  '다른 클럽 운영진은 거부'
);

-- 3) 족구 클럽 VALIDATION_FAILED (종목 가드)
select test_as_user('c3333333-3333-4333-8333-333333333333');
select throws_ok(
  format(
    $q$select public.set_member_fixed_handicap(%L::uuid, %L::uuid, 10)$q$,
    (select club_id from tmp_jokgu),
    'c3333333-3333-4333-8333-333333333333'
  ),
  'P0001', 'VALIDATION_FAILED',
  '골프가 아닌 클럽은 수동 핸디 불가'
);

-- 4) 범위 밖
select test_as_user('a1111111-1111-4111-8111-111111111111');
select throws_ok(
  format(
    $q$select public.set_member_fixed_handicap(%L::uuid, %L::uuid, 54.1)$q$,
    (select club_id from tmp_golf),
    'b2222222-2222-4222-8222-222222222222'
  ),
  'P0001', 'VALIDATION_FAILED',
  '54 초과는 VALIDATION_FAILED'
);

select throws_ok(
  format(
    $q$select public.set_member_fixed_handicap(%L::uuid, %L::uuid, -0.1)$q$,
    (select club_id from tmp_golf),
    'b2222222-2222-4222-8222-222222222222'
  ),
  'P0001', 'VALIDATION_FAILED',
  '음수는 VALIDATION_FAILED'
);

-- 5) 소수 2자리 거부
select throws_ok(
  format(
    $q$select public.set_member_fixed_handicap(%L::uuid, %L::uuid, 12.34)$q$,
    (select club_id from tmp_golf),
    'b2222222-2222-4222-8222-222222222222'
  ),
  'P0001', 'VALIDATION_FAILED',
  '소수 2자리는 VALIDATION_FAILED'
);

-- 6) 운영진 정상 저장
select lives_ok(
  format(
    $q$select public.set_member_fixed_handicap(%L::uuid, %L::uuid, 12.5)$q$,
    (select club_id from tmp_golf),
    'b2222222-2222-4222-8222-222222222222'
  ),
  '운영진이 수동 핸디 12.5 저장'
);

select is(
  (select value from member_fixed_handicaps
   where club_id = (select club_id from tmp_golf)
     and user_id = 'b2222222-2222-4222-8222-222222222222'),
  12.5::numeric,
  '저장된 수동 핸디 12.5'
);

-- 7) 조편성: 수동 > 계산 (스크린 18.0보다 fixed 12.5)
select test_as_user('a1111111-1111-4111-8111-111111111111');
create temporary table tmp_event as
select public.upsert_event(jsonb_build_object(
  'club_id', (select club_id from tmp_golf),
  'title', '조편성 핸디',
  'starts_at', now() + interval '3 days',
  'round_kind', 'screen'
)) as event_id;

reset role;
insert into event_rsvps(event_id, user_id, status)
select event_id, 'b2222222-2222-4222-8222-222222222222', 'going' from tmp_event;

select test_as_user('a1111111-1111-4111-8111-111111111111');
select results_eq(
  format(
    $q$select user_id, handicap, source, provisional
       from public.list_group_handicaps(%L::uuid)
       where user_id = 'b2222222-2222-4222-8222-222222222222'$q$,
    (select event_id from tmp_event)
  ),
  $$values
    ('b2222222-2222-4222-8222-222222222222'::uuid, 12.5::numeric, 'fixed', false)$$,
  '조편성 핸디는 수동(fixed)이 계산(handicap_screen)보다 우선'
);

-- 8) null로 삭제 → 계산 핸디로 복귀
select lives_ok(
  format(
    $q$select public.set_member_fixed_handicap(%L::uuid, %L::uuid, null)$q$,
    (select club_id from tmp_golf),
    'b2222222-2222-4222-8222-222222222222'
  ),
  'null이면 수동 핸디 삭제'
);

select results_eq(
  format(
    $q$select user_id, handicap, source, provisional
       from public.list_group_handicaps(%L::uuid)
       where user_id = 'b2222222-2222-4222-8222-222222222222'$q$,
    (select event_id from tmp_event)
  ),
  $$values
    ('b2222222-2222-4222-8222-222222222222'::uuid, 18.0::numeric, 'handicap_screen', false)$$,
  '수동 삭제 후 클럽 핸디캡(계산) 사용'
);

-- 9) 명부(자리계정·is_placeholder)도 profiles.id(=user_id)가 있어 수동 핸디 저장 가능
--    → 앱 미가입이어도 편집 시트에서 바로 입력 (가입 후 안내 UI 불필요)
select lives_ok(
  format(
    $q$select public.set_member_fixed_handicap(%L::uuid, %L::uuid, 20.0)$q$,
    (select club_id from tmp_golf),
    'e5555555-5555-4555-8555-555555555555'
  ),
  '명부(placeholder) 회원도 수동 핸디를 넣을 수 있다'
);

-- 10) grant
select ok(
  has_function_privilege('authenticated', 'public.set_member_fixed_handicap(uuid,uuid,numeric)', 'execute'),
  'authenticated에 set_member_fixed_handicap EXECUTE'
);

select ok(
  has_function_privilege('authenticated', 'public.list_group_handicaps(uuid)', 'execute'),
  'authenticated에 list_group_handicaps EXECUTE'
);

select * from finish();
rollback;

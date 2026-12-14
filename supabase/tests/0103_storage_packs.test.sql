-- T-074: 용량 팩 시드·한도·수동 부여 권한 (FR-G14~G16)
begin;
create extension if not exists pgtap with schema extensions;
select plan(25);

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
  ('a1111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','pa@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
  ('b2222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ow@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
  ('c3333333-3333-4333-8333-333333333333','00000000-0000-0000-0000-000000000000','authenticated','authenticated','mb@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
  ('d4444444-4444-4444-8444-444444444444','00000000-0000-0000-0000-000000000000','authenticated','authenticated','o2@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());

insert into public.profiles(id, nickname) values
  ('a1111111-1111-4111-8111-111111111111','플랫'),
  ('b2222222-2222-4222-8222-222222222222','오너A'),
  ('c3333333-3333-4333-8333-333333333333','회원'),
  ('d4444444-4444-4444-8444-444444444444','오너B');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

create or replace function test_as_service() returns void language plpgsql as $$
begin
  execute 'set local role service_role';
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claim.role', 'service_role', true);
end; $$;

-- ── plans 시드 (활성 4건 유지) ────────────────────────────────
select is(
  (select count(*)::int from public.plans where active),
  4,
  '활성 plans 4건 (free + addon_20g/50g/100g)'
);
select is(
  (select count(*)::int from public.plans where code in ('plus','pro') and not active),
  2,
  'plus·pro 비활성'
);
select is(
  (select price_minor from public.plans where code = 'addon_20g'),
  1900::bigint,
  'addon_20g 월 1,900원'
);
select is(
  (select price_annual_minor from public.plans where code = 'addon_20g'),
  19000::bigint,
  'addon_20g 연 19,000원'
);
select is(
  (select price_minor from public.plans where code = 'addon_50g'),
  3900::bigint,
  'addon_50g 월 3,900원'
);
select is(
  (select price_annual_minor from public.plans where code = 'addon_100g'),
  69000::bigint,
  'addon_100g 연 69,000원'
);
select is(
  (select quota_bytes from public.plans where code = 'addon_20g'),
  21474836480::bigint,
  'addon_20g = 20GB'
);
select is(
  (select quota_bytes from public.plans where code = 'addon_100g'),
  107374182400::bigint,
  'addon_100g = 100GB'
);

select ok(
  not public.is_billing_enabled(),
  'billing_enabled=false'
);

-- 클럽 2곳
select test_as_user('b2222222-2222-4222-8222-222222222222');
select public.create_club('클럽A', 'golf', '경기 의정부', 'KR', 'event_first', null);
reset role;
select test_as_user('d4444444-4444-4444-8444-444444444444');
select public.create_club('클럽B', 'golf', '서울 강남', 'KR', 'event_first', null);
reset role;

create temporary table tmp_c as
select
  (select id from public.clubs where name = '클럽A') as club_a,
  (select id from public.clubs where name = '클럽B') as club_b;
grant select on tmp_c to authenticated, service_role;

select is(
  (select count(*)::int from public.club_subscriptions where club_id in (select club_a from tmp_c union select club_b from tmp_c)),
  2,
  '클럽 생성 시 club_subscriptions 자동 생성'
);

select is(
  public.compute_club_quota_bytes('free', '[]'::jsonb),
  5368709120::bigint,
  '한도: free만 = 5GB'
);

select is(
  public.compute_club_quota_bytes(
    'free',
    '[{"code":"addon_20g","qty":1},{"code":"addon_50g","qty":1}]'::jsonb
  ),
  (5368709120::bigint + 21474836480::bigint + 53687091200::bigint),
  '한도: 5GB + 20GB + 50GB'
);

select is(
  public.compute_club_quota_bytes(
    'free',
    '[{"code":"addon_100g","qty":2}]'::jsonb
  ),
  (5368709120::bigint + 107374182400::bigint * 2),
  '한도: 5GB + 100GB×2'
);

-- ── 권한 없는 부여 차단 ──────────────────────────────────────
select test_as_user('b2222222-2222-4222-8222-222222222222');
select throws_ok(
  format(
    $$select public.grant_club_storage_addon(%L::uuid, 'addon_20g', 1)$$,
    (select club_a from tmp_c)
  ),
  '42501',
  null,
  '클럽 오너(비 플랫폼 관리자) 부여 거부'
);
reset role;

select test_as_user('c3333333-3333-4333-8333-333333333333');
select throws_ok(
  format(
    $$select public.grant_club_storage_addon(%L::uuid, 'addon_20g', 1)$$,
    (select club_a from tmp_c)
  ),
  '42501',
  null,
  '일반 회원 부여 거부'
);
reset role;

-- ── service_role 부여 + 다른 클럽 불변 ────────────────────────
select test_as_service();
select is(
  (public.grant_club_storage_addon((select club_a from tmp_c), 'addon_20g', 1)->>'quota_bytes')::bigint,
  (5368709120::bigint + 21474836480::bigint),
  'service_role: A에 +20GB → 한도 25GB'
);
reset role;

select is(
  (select quota_bytes from public.storage_usage where club_id = (select club_a from tmp_c)),
  (5368709120::bigint + 21474836480::bigint),
  'storage_usage A quota 반영'
);
select is(
  (select quota_bytes from public.storage_usage where club_id = (select club_b from tmp_c)),
  5368709120::bigint,
  '다른 클럽 B quota 불변(5GB)'
);

-- ── 플랫폼 관리자: A 추가 팩, B 직접 부여 시도는 오너B 차단 이미 검증.
--    플랫폼 관리자가 B에 부여해도 A와 분리되는지
insert into public.platform_admins(user_id)
values ('a1111111-1111-4111-8111-111111111111');

select test_as_user('a1111111-1111-4111-8111-111111111111');
select ok(public.is_platform_admin(), '플랫폼 관리자 판정');
select is(
  (public.grant_club_storage_addon((select club_b from tmp_c), 'addon_50g', 1)->>'quota_bytes')::bigint,
  (5368709120::bigint + 53687091200::bigint),
  '플랫폼 관리자: B에 +50GB → 55GB'
);
reset role;

select is(
  (select quota_bytes from public.storage_usage where club_id = (select club_a from tmp_c)),
  (5368709120::bigint + 21474836480::bigint),
  'B 부여 후 A quota 불변'
);

-- ── RLS: 다른 클럽 구독 차단 ──────────────────────────────────
select test_as_user('b2222222-2222-4222-8222-222222222222');
select is(
  (select count(*)::int from public.club_subscriptions where club_id = (select club_b from tmp_c)),
  0,
  '클럽A 오너는 클럽B 구독을 읽지 못한다'
);
select throws_ok(
  format(
    $$update public.club_subscriptions set addons = '[{"code":"addon_100g","qty":1}]'::jsonb where club_id = %L::uuid$$,
    (select club_a from tmp_c)
  ),
  '42501',
  null,
  'P6: club_subscriptions 클라이언트 update 거부'
);
reset role;

-- grants
select ok(
  has_table_privilege('authenticated', 'public.club_subscriptions', 'SELECT')
  and not has_table_privilege('authenticated', 'public.club_subscriptions', 'INSERT')
  and not has_table_privilege('authenticated', 'public.club_subscriptions', 'UPDATE'),
  'club_subscriptions grant: SELECT만'
);
select ok(
  not has_table_privilege('authenticated', 'public.platform_admins', 'SELECT')
  and not has_table_privilege('authenticated', 'public.platform_admins', 'INSERT'),
  'platform_admins: authenticated 접근 없음'
);

select * from finish();
rollback;

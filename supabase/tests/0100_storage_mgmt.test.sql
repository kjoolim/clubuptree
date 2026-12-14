-- T-073: 용량 대시보드·대사·원가·권한 (FR-G12·G13, NFR-11)
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
  ('a1111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','sa@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
  ('b2222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','sm@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
  ('c3333333-3333-4333-8333-333333333333','00000000-0000-0000-0000-000000000000','authenticated','authenticated','so@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());
insert into public.profiles(id, nickname) values
  ('a1111111-1111-4111-8111-111111111111','운영'),
  ('b2222222-2222-4222-8222-222222222222','회원'),
  ('c3333333-3333-4333-8333-333333333333','외부');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.create_club('용량클럽', 'golf', '서울', 'KR', 'event_first', null);
reset role;
create temporary table tmp_c as select id as club from public.clubs where name = '용량클럽';
grant select on tmp_c to authenticated, service_role;

insert into public.club_members(club_id, user_id, role, status)
select club, 'b2222222-2222-4222-8222-222222222222', 'member', 'active' from tmp_c;

insert into public.albums (id, club_id, title, created_by)
select 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', club, '정모', 'a1111111-1111-4111-8111-111111111111'
from tmp_c;

insert into public.media (
  id, club_id, album_id, uploader_id, kind, status, key_prefix, variants, sha256, total_bytes
)
select
  'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
  club,
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
  'b2222222-2222-4222-8222-222222222222',
  'image',
  'ready',
  'clubs/' || club::text || '/albums/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1/cccccccc-cccc-4ccc-8ccc-ccccccccccc1/',
  '{"lg":{"bytes":900},"th":{"bytes":100}}'::jsonb,
  'hash1',
  1000
from tmp_c;

-- used_bytes 를 일부러 어긋나게
update public.storage_usage
set used_bytes = 0, file_count = 0, last_alert_pct = 0
where club_id = (select club from tmp_c);

-- ── grants / RLS ─────────────────────────────────────────────
select ok(
  not has_table_privilege('authenticated', 'public.admin_cost_daily', 'SELECT'),
  'authenticated는 admin_cost_daily SELECT 불가 (P6)'
);
select ok(
  has_table_privilege('service_role', 'public.admin_cost_daily', 'INSERT'),
  'service_role은 admin_cost_daily INSERT 가능'
);

select ok(
  has_function_privilege(
    'authenticated',
    'public.get_storage_dashboard(uuid)',
    'EXECUTE'
  ),
  'authenticated는 get_storage_dashboard 실행 가능'
);
select ok(
  not has_function_privilege(
    'authenticated',
    'public.reconcile_club_storage_usage(uuid, timestamp with time zone)',
    'EXECUTE'
  ),
  'authenticated는 reconcile 실행 불가'
);
select ok(
  not has_function_privilege(
    'authenticated',
    'public.list_purgeable_media(timestamp with time zone)',
    'EXECUTE'
  ),
  'authenticated는 list_purgeable_media 실행 불가'
);
select ok(
  not has_function_privilege(
    'authenticated',
    'public.aggregate_admin_cost_daily(date, timestamp with time zone)',
    'EXECUTE'
  ),
  'authenticated는 aggregate_admin_cost_daily 실행 불가'
);
select ok(
  not has_function_privilege(
    'anon',
    'public.invoke_storage_reconcile()',
    'EXECUTE'
  ),
  'anon은 invoke_storage_reconcile 실행 불가'
);
select ok(
  has_function_privilege(
    'service_role',
    'public.invoke_storage_reconcile()',
    'EXECUTE'
  ),
  'service_role은 invoke_storage_reconcile 실행 가능'
);

-- ── 회원 거부 / 운영진 허용 ──────────────────────────────────
select test_as_user('b2222222-2222-4222-8222-222222222222');
select throws_ok(
  $$select public.get_storage_dashboard((select club from tmp_c))$$,
  '42501',
  null,
  '회원은 get_storage_dashboard 거부'
);

select test_as_user('c3333333-3333-4333-8333-333333333333');
select throws_ok(
  $$select public.get_storage_dashboard((select club from tmp_c))$$,
  '42501',
  null,
  '외부인은 get_storage_dashboard 거부'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
select ok(
  (public.get_storage_dashboard((select club from tmp_c))->>'file_count')::int >= 0,
  '운영진은 대시보드를 읽는다'
);
select is(
  public.get_storage_dashboard((select club from tmp_c))->'large_media'->0 ? 'uploader_id',
  false,
  'large_media에 uploader_id 없음'
);
select is(
  public.get_storage_dashboard((select club from tmp_c))->'large_media'->0->>'total_bytes',
  '1000',
  '큰 파일 바이트 노출'
);
reset role;

-- ── 대사 ─────────────────────────────────────────────────────
set local role service_role;
select is(
  (public.reconcile_club_storage_usage((select club from tmp_c), now())->>'clubs')::int,
  1,
  '대사 1클럽'
);
select is(
  (select used_bytes from public.storage_usage where club_id = (select club from tmp_c)),
  1000::bigint,
  '대사 후 used_bytes = ready 합'
);
select is(
  (select file_count from public.storage_usage where club_id = (select club from tmp_c)),
  1,
  '대사 후 file_count = 1'
);

-- 80% 임계 알림 (quota 5GiB, ready ≈ 4.1GiB)
update public.storage_usage
set used_bytes = 0,
    quota_bytes = 5368709120,
    last_alert_pct = 0,
    reserved_bytes = 0
where club_id = (select club from tmp_c);

update public.media
set total_bytes = 4400642458
where id = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1';

select ok(
  (public.reconcile_club_storage_usage((select club from tmp_c), now())->>'alerts_enqueued')::int >= 1,
  '80% 도달 시 운영진 알림 enqueue'
);
select is(
  (select last_alert_pct from public.storage_usage where club_id = (select club from tmp_c)),
  80,
  'last_alert_pct = 80'
);
select ok(
  exists (
    select 1 from public.notifications
    where key = 'storage.threshold'
      and club_id = (select club from tmp_c)
      and user_id = 'a1111111-1111-4111-8111-111111111111'
  ),
  '운영진에게 storage.threshold 알림'
);
select ok(
  not exists (
    select 1 from public.notifications
    where key = 'storage.threshold'
      and club_id = (select club from tmp_c)
      and user_id = 'b2222222-2222-4222-8222-222222222222'
  ),
  '일반 회원에게는 용량 알림 없음'
);

-- 원가 집계
select ok(
  (public.aggregate_admin_cost_daily('2026-12-14'::date, now())->>'clubs')::int >= 1,
  '원가 집계 clubs >= 1'
);
select ok(
  exists (
    select 1 from public.admin_cost_daily
    where day = '2026-12-14' and club_id = (select club from tmp_c)
  ),
  'admin_cost_daily 행 생성'
);

-- 30일 경과 purge 후보
insert into public.media (
  id, club_id, album_id, uploader_id, kind, status, key_prefix, variants, sha256, total_bytes, deleted_at
)
select
  'dddddddd-dddd-4ddd-8ddd-ddddddddddd1',
  club,
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
  'a1111111-1111-4111-8111-111111111111',
  'image',
  'deleted',
  'clubs/' || club::text || '/albums/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1/dddddddd-dddd-4ddd-8ddd-ddddddddddd1/',
  '{}'::jsonb,
  'hashdel',
  10,
  now() - interval '31 days'
from tmp_c;

select is(
  jsonb_array_length(public.list_purgeable_media(now())),
  1,
  '31일 지난 deleted 1건 purge 후보'
);
select is(
  public.purge_media_hard(array['dddddddd-dddd-4ddd-8ddd-ddddddddddd1'::uuid]),
  1,
  '하드 삭제 1건'
);

reset role;
select * from finish();
rollback;

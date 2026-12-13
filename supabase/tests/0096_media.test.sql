-- T-070: 미디어 스키마 RLS·grant·plans 시드 (04 §10·§12 P1·P6·P7·P8)
begin;
create extension if not exists pgtap with schema extensions;
select plan(39);

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
  ('a1111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ma@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
  ('b2222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','mm@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
  ('c3333333-3333-4333-8333-333333333333','00000000-0000-0000-0000-000000000000','authenticated','authenticated','mo@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());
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

-- ── plans 시드 · P8 ──────────────────────────────────────────
select is(
  (select count(*)::int from public.plans where active),
  4,
  'plans 시드 4건 (free/plus/pro/addon_50g)'
);
select is(
  (select quota_bytes from public.plans where code = 'free'),
  5368709120::bigint,
  'Free 5GB'
);
select is(
  (select quota_bytes from public.plans where code = 'addon_50g'),
  53687091200::bigint,
  'addon_50g = 50GB'
);

select test_as_user('b2222222-2222-4222-8222-222222222222');
select is(
  (select count(*)::int from public.plans where code = 'plus'),
  1,
  'P8: 로그인 사용자는 plans를 읽는다'
);
select throws_ok(
  $$insert into public.plans(code, kind, quota_bytes, max_video_sec, max_video_bytes, original_quality, price_minor)
    values ('x','base',1,0,0,false,0)$$,
  '42501',
  null,
  'P8: plans 클라이언트 insert 거부'
);

-- 클럽 2곳
select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.create_club('미디어골프', 'golf', '경기 의정부', 'KR', 'event_first', null);
reset role;
create temporary table tmp_g as select id as club from public.clubs where name = '미디어골프';
grant select on tmp_g to authenticated;
insert into public.club_members(club_id, user_id, role, status)
select club, 'b2222222-2222-4222-8222-222222222222', 'member', 'active' from tmp_g;

select test_as_user('c3333333-3333-4333-8333-333333333333');
select public.create_club('미디어족구', 'jokgu', null, 'KR', 'event_first', null);
reset role;
create temporary table tmp_j as select id as club from public.clubs where name = '미디어족구';
grant select on tmp_j to authenticated;

-- ── albums P1 / 쓰기 ─────────────────────────────────────────
select test_as_user('b2222222-2222-4222-8222-222222222222');
select lives_ok(
  $$insert into public.albums (id, club_id, title, created_by)
    values (
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      (select club from tmp_g),
      '정모 사진',
      'b2222222-2222-4222-8222-222222222222'
    )$$,
  '회원은 앨범을 만든다'
);

select test_as_user('c3333333-3333-4333-8333-333333333333');
select is(
  (select count(*)::int from public.albums where club_id = (select club from tmp_g)),
  0,
  '다른 클럽 회원은 albums를 읽지 못한다'
);
select throws_ok(
  $$insert into public.albums (club_id, title, created_by)
    values (
      (select club from tmp_g),
      '침입',
      'c3333333-3333-4333-8333-333333333333'
    )$$,
  '42501',
  null,
  '다른 클럽 회원은 albums를 쓰지 못한다'
);

-- admins-only 앨범
reset role;
insert into public.albums (id, club_id, title, visibility, created_by)
select 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', club, '운영진만', 'admins',
       'a1111111-1111-4111-8111-111111111111'
from tmp_g;

select test_as_user('b2222222-2222-4222-8222-222222222222');
select is(
  (select count(*)::int from public.albums where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),
  0,
  '일반 회원은 admins 앨범을 읽지 못한다'
);
select test_as_user('a1111111-1111-4111-8111-111111111111');
select is(
  (select count(*)::int from public.albums where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),
  1,
  '운영진은 admins 앨범을 읽는다'
);

-- 앨범 보안: club_id 이전·다른 클럽 event_id 차단
reset role;
insert into public.events (id, club_id, kind, title, starts_at, created_by)
select
  'e0700000-0000-4000-8000-000000000001',
  club,
  'regular',
  '골프 정모',
  '2099-06-01 06:00:00+00',
  'a1111111-1111-4111-8111-111111111111'
from tmp_g;
insert into public.events (id, club_id, kind, title, starts_at, created_by)
select
  'e0700000-0000-4000-8000-000000000002',
  club,
  'regular',
  '족구 정모',
  '2099-06-02 06:00:00+00',
  'c3333333-3333-4333-8333-333333333333'
from tmp_j;

select test_as_user('b2222222-2222-4222-8222-222222222222');
select throws_ok(
  $$update public.albums
    set club_id = (select club from tmp_j)
    where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'$$,
  '42501',
  null,
  '작성자가 club_id를 다른 클럽으로 바꾸지 못한다'
);
select throws_ok(
  $$update public.albums
    set event_id = 'e0700000-0000-4000-8000-000000000002'
    where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'$$,
  'P0001',
  'VALIDATION_FAILED',
  '작성자가 다른 클럽 event_id로 수정하지 못한다'
);
select throws_ok(
  $$insert into public.albums (club_id, title, created_by, event_id)
    values (
      (select club from tmp_g),
      '침입 일정',
      'b2222222-2222-4222-8222-222222222222',
      'e0700000-0000-4000-8000-000000000002'
    )$$,
  'P0001',
  'VALIDATION_FAILED',
  'insert 시 다른 클럽 event_id는 거부'
);
select lives_ok(
  $$update public.albums
    set event_id = 'e0700000-0000-4000-8000-000000000001',
        title = '정모 사진(일정)'
    where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'$$,
  '같은 클럽 event_id로 수정은 된다'
);
select test_as_user('c3333333-3333-4333-8333-333333333333');
select is(
  (select count(*)::int from public.albums where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  0,
  '비회원(다른 클럽)은 해당 앨범 select 0행'
);

-- ── media: 쓰기 grant 없음 · ready 읽기 ───────────────────────
select test_as_user('b2222222-2222-4222-8222-222222222222');
select throws_ok(
  $$insert into public.media (
      club_id, album_id, uploader_id, kind, status, key_prefix, variants, sha256
    ) values (
      (select club from tmp_g),
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      'b2222222-2222-4222-8222-222222222222',
      'image', 'ready', 'clubs/x/', '{}'::jsonb, 'abc'
    )$$,
  '42501',
  null,
  'P6: media 클라이언트 insert 거부 (grant 없음)'
);

reset role;
insert into public.media (
  id, club_id, album_id, uploader_id, kind, status, key_prefix, variants, sha256, total_bytes
) values
  (
    '11111111-1111-4111-8111-111111111101',
    (select club from tmp_g),
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    'b2222222-2222-4222-8222-222222222222',
    'image', 'ready', 'clubs/g/albums/a/m1/', '{"orig":{"bytes":10}}'::jsonb, 'hash-ready-1', 10
  ),
  (
    '22222222-2222-4222-8222-222222222201',
    (select club from tmp_g),
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    'b2222222-2222-4222-8222-222222222222',
    'image', 'reserved', 'clubs/g/albums/a/m2/', '{}'::jsonb, 'hash-res-1', 0
  ),
  (
    '33333333-3333-4333-8333-333333333301',
    (select club from tmp_j),
    null,
    'c3333333-3333-4333-8333-333333333333',
    'image', 'ready', 'clubs/j/albums/x/m3/', '{}'::jsonb, 'hash-other', 5
  );

select test_as_user('b2222222-2222-4222-8222-222222222222');
select is(
  (select count(*)::int from public.media where id = '11111111-1111-4111-8111-111111111101'),
  1,
  'P1: 회원은 ready 미디어를 읽는다'
);
select is(
  (select count(*)::int from public.media where id = '22222222-2222-4222-8222-222222222201'),
  1,
  '업로더는 reserved 미디어를 읽는다'
);
select is(
  (select count(*)::int from public.media where id = '33333333-3333-4333-8333-333333333301'),
  0,
  '다른 클럽 ready 미디어는 읽지 못한다'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
select is(
  (select count(*)::int from public.media where id = '22222222-2222-4222-8222-222222222201'),
  1,
  '운영진은 reserved 미디어를 읽는다'
);

-- ── upload_reservations / user_upload_daily P6 ───────────────
select test_as_user('b2222222-2222-4222-8222-222222222222');
select throws_ok(
  $$insert into public.upload_reservations (club_id, user_id, bytes, expires_at)
    values ((select club from tmp_g), 'b2222222-2222-4222-8222-222222222222', 100, now() + interval '15 minutes')$$,
  '42501',
  null,
  'P6: upload_reservations 클라이언트 insert 거부'
);
select throws_ok(
  $$insert into public.user_upload_daily (club_id, user_id, day, bytes, files)
    values ((select club from tmp_g), 'b2222222-2222-4222-8222-222222222222', current_date, 1, 1)$$,
  '42501',
  null,
  'P6: user_upload_daily 클라이언트 insert 거부'
);
select throws_ok(
  $$select count(*) from public.upload_reservations$$,
  '42501',
  null,
  'P6: upload_reservations 클라이언트 SELECT 거부'
);

-- storage_usage: 운영진만 (기존 P7)
select test_as_user('b2222222-2222-4222-8222-222222222222');
select is(
  (select count(*)::int from public.storage_usage where club_id = (select club from tmp_g)),
  0,
  '일반 회원은 storage_usage를 읽지 못한다'
);
select test_as_user('a1111111-1111-4111-8111-111111111111');
select is(
  (select count(*)::int from public.storage_usage where club_id = (select club from tmp_g)),
  1,
  '운영진은 storage_usage를 읽는다'
);
select throws_ok(
  $$update public.storage_usage set used_bytes = 1 where club_id = (select club from tmp_g)$$,
  '42501',
  null,
  'P6: storage_usage 클라이언트 update 거부'
);

-- ── media_reports P7 ─────────────────────────────────────────
select test_as_user('b2222222-2222-4222-8222-222222222222');
select lives_ok(
  $$insert into public.media_reports (media_id, reporter, reason)
    values (
      '11111111-1111-4111-8111-111111111101',
      'b2222222-2222-4222-8222-222222222222',
      '부적절한 사진'
    )$$,
  '회원은 ready 미디어를 신고한다'
);

select test_as_user('c3333333-3333-4333-8333-333333333333');
select is(
  (select count(*)::int from public.media_reports),
  0,
  '다른 클럽 회원은 media_reports를 읽지 못한다'
);
select throws_ok(
  $$insert into public.media_reports (media_id, reporter, reason)
    values (
      '11111111-1111-4111-8111-111111111101',
      'c3333333-3333-4333-8333-333333333333',
      '침입 신고'
    )$$,
  '42501',
  null,
  '다른 클럽 회원은 신고하지 못한다'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
select is(
  (select count(*)::int from public.media_reports where media_id = '11111111-1111-4111-8111-111111111101'),
  1,
  'P7: 운영진은 media_reports를 읽는다'
);

-- ── grant allow-list (새 테이블) ─────────────────────────────
reset role;
select ok(
  has_table_privilege('authenticated', 'public.albums', 'SELECT')
  and has_table_privilege('authenticated', 'public.albums', 'INSERT')
  and has_table_privilege('authenticated', 'public.albums', 'DELETE')
  and not has_table_privilege('authenticated', 'public.albums', 'UPDATE'),
  'albums grant: SELECT/INSERT/DELETE (테이블 UPDATE 없음 → 컬럼 단위)'
);
select ok(
  has_column_privilege('authenticated', 'public.albums', 'title', 'UPDATE')
  and has_column_privilege('authenticated', 'public.albums', 'visibility', 'UPDATE')
  and has_column_privilege('authenticated', 'public.albums', 'cover_media_id', 'UPDATE')
  and has_column_privilege('authenticated', 'public.albums', 'event_id', 'UPDATE')
  and not has_column_privilege('authenticated', 'public.albums', 'club_id', 'UPDATE')
  and not has_column_privilege('authenticated', 'public.albums', 'created_by', 'UPDATE'),
  'albums UPDATE는 title/visibility/cover/event만 (club_id·created_by 제외)'
);
select ok(
  has_table_privilege('authenticated', 'public.media', 'SELECT')
  and not has_table_privilege('authenticated', 'public.media', 'INSERT')
  and not has_table_privilege('authenticated', 'public.media', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.media', 'DELETE'),
  'media grant: SELECT만'
);
select ok(
  has_table_privilege('authenticated', 'public.plans', 'SELECT')
  and not has_table_privilege('authenticated', 'public.plans', 'INSERT'),
  'plans grant: SELECT만'
);
select ok(
  not has_table_privilege('authenticated', 'public.upload_reservations', 'SELECT')
  and not has_table_privilege('authenticated', 'public.user_upload_daily', 'SELECT'),
  'upload_reservations·user_upload_daily: authenticated grant 없음'
);
select ok(
  has_table_privilege('authenticated', 'public.media_reports', 'SELECT')
  and has_table_privilege('authenticated', 'public.media_reports', 'INSERT')
  and not has_table_privilege('authenticated', 'public.media_reports', 'UPDATE'),
  'media_reports grant: SELECT/INSERT'
);
select ok(
  not has_table_privilege('anon', 'public.albums', 'SELECT')
  and not has_table_privilege('anon', 'public.media', 'SELECT')
  and not has_table_privilege('anon', 'public.plans', 'SELECT'),
  'anon에 미디어 테이블 권한 없음'
);

-- TC-DB-RS-04: 새 profiles FK 가 merge 목록에
reset role;
select ok(
  exists (
    select 1 from public.merge_member_reference_targets()
    where table_name = 'media' and column_name = 'uploader_id'
  )
  and exists (
    select 1 from public.merge_member_reference_targets()
    where table_name = 'albums' and column_name = 'created_by'
  )
  and exists (
    select 1 from public.merge_member_reference_targets()
    where table_name = 'user_upload_daily' and column_name = 'user_id'
  )
  and exists (
    select 1 from public.merge_member_reference_targets()
    where table_name = 'media_reports' and column_name = 'reporter'
  )
  and exists (
    select 1 from public.merge_member_reference_targets()
    where table_name = 'upload_reservations' and column_name = 'user_id'
  ),
  'merge 목록에 미디어 profiles FK 5열'
);
select ok(
  exists (
    select 1 from public.merge_member_composite_key_targets()
    where table_name = 'user_upload_daily' and column_name = 'user_id'
  ),
  '0029 가드: user_upload_daily composite'
);

select * from finish();
rollback;

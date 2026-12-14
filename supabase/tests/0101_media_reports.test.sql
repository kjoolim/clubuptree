-- T-075: 미디어 신고·숨김 RLS·RPC·가시성 (FR-G07)
begin;
create extension if not exists pgtap with schema extensions;
select plan(30);

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
  ('a1111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ra@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
  ('b2222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','rm@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
  ('d4444444-4444-4444-8444-444444444444','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ru@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
  ('c3333333-3333-4333-8333-333333333333','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ro@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());
insert into public.profiles(id, nickname) values
  ('a1111111-1111-4111-8111-111111111111','운영'),
  ('b2222222-2222-4222-8222-222222222222','회원'),
  ('d4444444-4444-4444-8444-444444444444','작성'),
  ('c3333333-3333-4333-8333-333333333333','외부');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.create_club('신고골프', 'golf', '경기 의정부', 'KR', 'event_first', null);
reset role;
create temporary table tmp_g as select id as club from public.clubs where name = '신고골프';
grant select on tmp_g to authenticated;

insert into public.club_members(club_id, user_id, role, status)
select club, 'b2222222-2222-4222-8222-222222222222', 'member', 'active' from tmp_g;
insert into public.club_members(club_id, user_id, role, status)
select club, 'd4444444-4444-4444-8444-444444444444', 'member', 'active' from tmp_g;

select test_as_user('c3333333-3333-4333-8333-333333333333');
select public.create_club('신고족구', 'jokgu', null, 'KR', 'event_first', null);
reset role;

-- 앨범·미디어 시드 (service)
insert into public.albums (id, club_id, title, visibility, created_by)
select
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  club,
  '신고 앨범',
  'members',
  'd4444444-4444-4444-8444-444444444444'
from tmp_g;

insert into public.media (
  id, club_id, album_id, uploader_id, kind, status, key_prefix, variants,
  total_bytes, sha256
)
select
  '11111111-1111-4111-8111-111111111101',
  club,
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  'd4444444-4444-4444-8444-444444444444',
  'image',
  'ready',
  'clubs/' || club::text || '/albums/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/11111111-1111-4111-8111-111111111101/',
  '{"th":{"bytes":10},"lg":{"bytes":100}}'::jsonb,
  110,
  repeat('a', 64)
from tmp_g;

insert into public.media (
  id, club_id, album_id, uploader_id, kind, status, key_prefix, variants,
  total_bytes, sha256
)
select
  '11111111-1111-4111-8111-111111111102',
  club,
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  'd4444444-4444-4444-8444-444444444444',
  'image',
  'ready',
  'clubs/' || club::text || '/albums/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/11111111-1111-4111-8111-111111111102/',
  '{"th":{"bytes":10},"lg":{"bytes":100}}'::jsonb,
  110,
  repeat('b', 64)
from tmp_g;

-- ── 비회원 ───────────────────────────────────────────────────
select test_as_user('c3333333-3333-4333-8333-333333333333');
select throws_ok(
  $$select public.report_media(
    '11111111-1111-4111-8111-111111111101',
    'inappropriate'
  )$$,
  '42501',
  null,
  '비회원은 신고할 수 없다'
);
select throws_ok(
  $$select public.hide_media('11111111-1111-4111-8111-111111111101')$$,
  '42501',
  null,
  '비회원은 숨길 수 없다'
);
select throws_ok(
  $$select public.list_media_reports((select club from tmp_g), 'open', 50)$$,
  '42501',
  null,
  '비회원은 신고 목록을 볼 수 없다'
);
select is(
  (select count(*)::int from public.media_reports),
  0,
  '비회원은 media_reports SELECT 0'
);

-- ── 일반 회원 신고 ───────────────────────────────────────────
select test_as_user('b2222222-2222-4222-8222-222222222222');
select is(
  (public.report_media(
    '11111111-1111-4111-8111-111111111101',
    'inappropriate'
  )->>'created')::boolean,
  true,
  '회원은 ready 미디어를 신고한다'
);
select is(
  (public.report_media(
    '11111111-1111-4111-8111-111111111101',
    'spam'
  )->>'created')::boolean,
  false,
  '동일 회원 중복 신고는 무시된다'
);
select throws_ok(
  $$insert into public.media_reports (media_id, reporter, reason)
    values (
      '11111111-1111-4111-8111-111111111102',
      'b2222222-2222-4222-8222-222222222222',
      'other'
    )$$,
  '42501',
  null,
  'media_reports 직접 INSERT 거부'
);
select is(
  (select count(*)::int from public.media_reports),
  0,
  '일반 회원은 media_reports를 읽지 못한다 (신고자 비노출)'
);
select throws_ok(
  $$select public.hide_media('11111111-1111-4111-8111-111111111101')$$,
  '42501',
  null,
  '일반 회원은 숨길 수 없다'
);
select throws_ok(
  $$select public.list_media_reports((select club from tmp_g), 'open', 50)$$,
  '42501',
  null,
  '일반 회원은 신고 목록 거부'
);

-- ── 작성자: 자기 미디어 신고 거부 · 신고자 비노출 ─────────────
select test_as_user('d4444444-4444-4444-8444-444444444444');
select throws_ok(
  $$select public.report_media(
    '11111111-1111-4111-8111-111111111101',
    'other'
  )$$,
  'P0001',
  null,
  '작성자는 자기 미디어를 신고할 수 없다'
);
select is(
  (select count(*)::int from public.media_reports
    where media_id = '11111111-1111-4111-8111-111111111101'),
  0,
  '작성자는 신고 행·신고자를 조회하지 못한다'
);
select is(
  (select count(*)::int from public.media
    where id = '11111111-1111-4111-8111-111111111101' and status = 'ready'),
  1,
  '숨김 전 작성자는 ready 미디어를 본다'
);

-- ── 운영진: 목록·숨김·해제 ───────────────────────────────────
select test_as_user('a1111111-1111-4111-8111-111111111111');
select is(
  (select count(*)::int from public.media_reports
    where media_id = '11111111-1111-4111-8111-111111111101'),
  1,
  '운영진은 media_reports를 읽는다'
);
select is(
  (
    select (r->>'reporter')::uuid
    from jsonb_array_elements(
      public.list_media_reports((select club from tmp_g), 'open', 50)
    ) r
    limit 1
  ),
  'b2222222-2222-4222-8222-222222222222'::uuid,
  '운영진 신고 목록에 신고자가 포함된다'
);
select lives_ok(
  $$select public.hide_media('11111111-1111-4111-8111-111111111101')$$,
  '운영진은 미디어를 숨긴다'
);
select is(
  (select status::text from public.media where id = '11111111-1111-4111-8111-111111111101'),
  'hidden',
  '숨김 후 media.status = hidden'
);
select is(
  (select status from public.media_reports
    where media_id = '11111111-1111-4111-8111-111111111101'),
  'hidden',
  '숨김 후 open 신고는 hidden'
);

-- 숨김 후: 일반 회원 앨범·홈(ready) 제외
select test_as_user('b2222222-2222-4222-8222-222222222222');
select is(
  (select count(*)::int from public.media
    where album_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
      and status = 'ready'),
  1,
  '숨김 후 회원 앨범 ready 목록에서 제외 (남은 ready 1)'
);
select is(
  (select count(*)::int from public.media
    where club_id = (select club from tmp_g)
      and status = 'ready'
      and kind = 'image'),
  1,
  '숨김 후 홈 갤러리용 ready 이미지에서 제외'
);
select is(
  (select count(*)::int from public.media
    where id = '11111111-1111-4111-8111-111111111101'),
  0,
  '일반 회원은 hidden 미디어를 SELECT하지 못한다 (read-urls 대상 제외)'
);

-- 작성자·운영진은 hidden 가시
select test_as_user('d4444444-4444-4444-8444-444444444444');
select is(
  (select status::text from public.media where id = '11111111-1111-4111-8111-111111111101'),
  'hidden',
  '작성자는 숨긴 본인 미디어를 본다'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
select is(
  (select status::text from public.media where id = '11111111-1111-4111-8111-111111111101'),
  'hidden',
  '운영진은 숨긴 미디어를 본다'
);
select lives_ok(
  $$select public.unhide_media('11111111-1111-4111-8111-111111111101')$$,
  '운영진은 숨김을 해제한다'
);
select is(
  (select status::text from public.media where id = '11111111-1111-4111-8111-111111111101'),
  'ready',
  '해제 후 media.status = ready'
);

-- 두 번째 미디어 신고 후 dismiss
select test_as_user('b2222222-2222-4222-8222-222222222222');
select ok(
  (public.report_media(
    '11111111-1111-4111-8111-111111111102',
    'privacy'
  )->>'created')::boolean,
  '두 번째 미디어 신고'
);
select test_as_user('a1111111-1111-4111-8111-111111111111');
select lives_ok(
  $$select public.dismiss_media_report(
    (select id from public.media_reports
      where media_id = '11111111-1111-4111-8111-111111111102' limit 1)
  )$$,
  '운영진은 신고를 기각한다'
);

-- grant: INSERT 없음, SELECT만
reset role;
select ok(
  has_table_privilege('authenticated', 'public.media_reports', 'SELECT')
  and not has_table_privilege('authenticated', 'public.media_reports', 'INSERT')
  and not has_table_privilege('authenticated', 'public.media_reports', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.media_reports', 'DELETE'),
  'media_reports grant: SELECT만 (쓰기는 RPC)'
);
select ok(
  has_function_privilege(
    'authenticated',
    'public.report_media(uuid, public.media_report_reason)',
    'EXECUTE'
  )
  and has_function_privilege('authenticated', 'public.hide_media(uuid)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.unhide_media(uuid)', 'EXECUTE')
  and has_function_privilege(
    'authenticated',
    'public.list_media_reports(uuid, text, integer)',
    'EXECUTE'
  ),
  '신고·숨김 RPC는 authenticated EXECUTE'
);
select ok(
  not has_function_privilege(
    'authenticated',
    'public.mark_media_reports_removed(uuid[])',
    'EXECUTE'
  )
  and has_function_privilege(
    'service_role',
    'public.mark_media_reports_removed(uuid[])',
    'EXECUTE'
  ),
  'mark_media_reports_removed는 service_role 전용'
);

select * from finish();
rollback;

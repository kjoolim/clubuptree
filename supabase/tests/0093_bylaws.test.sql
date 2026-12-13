-- T-064: 회칙 파서·버전·RLS (FR-F01~F03, F07, TC-CORE-BY)
begin;
create extension if not exists pgtap with schema extensions;
select plan(32);

select set_config('app.now', '2026-06-01T00:00:00+00', true);

select is(
  (select public.parse_bylaw_text(E'제1장 총칙\n제1조(목적) 이 회는 친목을 도모한다.\n제2조(명칭) 이 회의 이름은 굿샷이다.')->'articles'->0->>'chapter'),
  '제1장 총칙',
  'TC-CORE-BY-01 장 제목'
);
select is(
  (select jsonb_array_length(public.parse_bylaw_text(E'제1장 총칙\n제1조(목적) 이 회는 친목을 도모한다.\n제2조(명칭) 이 회의 이름은 굿샷이다.')->'articles')),
  2,
  'TC-CORE-BY-01 조 2개'
);
select is(
  (select public.parse_bylaw_text(E'제1장 총칙\n제1조(목적) 이 회는 친목을 도모한다.\n제2조(명칭) 이 회의 이름은 굿샷이다.')->'articles'->0->>'title'),
  '목적',
  'TC-CORE-BY-01 제목 추출'
);
select is(
  (select public.parse_bylaw_text('제 3 조 (회비) 월 1만 원')->'articles'->0->>'number'),
  '제3조',
  'TC-CORE-BY-02 번호 3'
);
select is(
  (select public.parse_bylaw_text('제 3 조 (회비) 월 1만 원')->'articles'->0->>'title'),
  '회비',
  'TC-CORE-BY-02 제목 회비'
);
select ok(
  exists (
    select 1 from jsonb_array_elements(public.parse_bylaw_text(E'제1조(하나) 본문\n제1조(또하나) 중복\n제3조(셋) 본문')->'warnings') w
    where w->>'code' = 'duplicate_number' and w->>'articleNumber' = '제1조'
  ),
  'TC-CORE-BY-03 중복 경고'
);
select ok(
  exists (
    select 1 from jsonb_array_elements(public.parse_bylaw_text(E'제1조(하나) 본문\n제1조(또하나) 중복\n제3조(셋) 본문')->'warnings') w
    where w->>'code' = 'missing_number' and w->>'articleNumber' = '제2조'
  ),
  'TC-CORE-BY-03 빠진 조 경고'
);
select ok(
  exists (
    select 1 from public.merge_member_reference_targets()
    where table_name = 'bylaw_versions' and column_name = 'created_by'
  ),
  '병합 대상에 bylaw_versions.created_by'
);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('a1111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','bo@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('b2222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','bm@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('c3333333-3333-4333-8333-333333333333','00000000-0000-0000-0000-000000000000','authenticated','authenticated','bj@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());
insert into public.profiles(id, nickname) values
 ('a1111111-1111-4111-8111-111111111111','운영'),
 ('b2222222-2222-4222-8222-222222222222','회원'),
 ('c3333333-3333-4333-8333-333333333333','다른');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.create_club('회칙골프', 'golf', '경기 의정부', 'KR', 'event_first', null);
reset role;
create temporary table tmp_g as select id as club from public.clubs where name = '회칙골프';
grant select on tmp_g to authenticated;
insert into public.club_members(club_id, user_id, role, status)
select club, 'b2222222-2222-4222-8222-222222222222', 'member', 'active' from tmp_g;

select test_as_user('c3333333-3333-4333-8333-333333333333');
select public.create_club('회칙족구', 'jokgu', null, 'KR', 'event_first', null);
reset role;
create temporary table tmp_j as select id as club from public.clubs where name = '회칙족구';
grant select on tmp_j to authenticated;

select test_as_user('a1111111-1111-4111-8111-111111111111');
select lives_ok(
  $$select public.save_bylaw_draft(
      (select club from tmp_g),
      '[{"chapter":"제1장 총칙","ord":1,"number":"제1조","title":"목적","body":"친목을 도모한다"},{"chapter":"제1장 총칙","ord":2,"number":"제2조","title":"명칭","body":"굿샷"}]'::jsonb,
      '첫 회칙'
    )$$,
  '운영진 초안 저장'
);
reset role;
create temporary table tmp_v as
  select id as version from public.bylaw_versions where club_id = (select club from tmp_g);
grant select on tmp_v to authenticated;

select is(
  (select status from public.bylaw_versions where id = (select version from tmp_v)),
  'draft',
  '저장 직후는 초안'
);
select is(
  (select count(*)::int from public.bylaw_articles where version_id = (select version from tmp_v)),
  2,
  '초안에 조 2개'
);

select test_as_user('b2222222-2222-4222-8222-222222222222');
select throws_ok(
  $$select public.save_bylaw_draft(
      (select club from tmp_g),
      '[{"number":"제1조","title":"목적","body":"본문"}]'::jsonb,
      '회원'
    )$$,
  'P0001',
  'FORBIDDEN',
  '일반 회원은 초안 저장 거부'
);
select throws_ok(
  $$select public.get_club_bylaw((select club from tmp_g), (select version from tmp_v))$$,
  'P0001',
  'FORBIDDEN',
  '일반 회원은 초안 열람 거부'
);
select is(
  (select public.list_bylaw_versions((select club from tmp_g))),
  '[]'::jsonb,
  '일반 회원 목록에 초안 없음'
);
select throws_ok(
  $$insert into public.bylaw_versions (club_id, version_no, status, created_by)
    select club, 9, 'draft', 'b2222222-2222-4222-8222-222222222222' from tmp_g$$,
  '42501',
  null,
  '회원 직접 insert 거부'
);

select test_as_user('c3333333-3333-4333-8333-333333333333');
select throws_ok(
  $$select public.get_club_bylaw((select club from tmp_g), null)$$,
  'P0001',
  'FORBIDDEN',
  '다른 클럽 회원 읽기 거부'
);
select is(
  (select count(*)::int from public.bylaw_versions where club_id = (select club from tmp_g)),
  0,
  '다른 클럽은 RLS로 버전을 못 본다'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
select is(
  (select public.get_club_bylaw((select club from tmp_g), (select version from tmp_v))->'articles'->0->>'title'),
  '목적',
  '운영진은 초안을 본다'
);
select lives_ok(
  $$select public.activate_bylaw((select version from tmp_v))$$,
  '초안을 바로 시행'
);
reset role;

select is(
  (select status from public.bylaw_versions where id = (select version from tmp_v)),
  'active',
  '시행 후 active'
);
select is(
  (select count(*)::int from public.bylaw_versions where club_id = (select club from tmp_g) and status = 'active'),
  1,
  'active는 클럽당 하나'
);
select is(
  (select effective_at from public.bylaw_versions where id = (select version from tmp_v)),
  '2026-06-01T00:00:00+00'::timestamptz,
  '시행 시각은 app_now'
);
select ok(
  exists (
    select 1 from public.audit_logs
    where club_id = (select club from tmp_g) and action = 'bylaw.amend'
  ),
  '시행 시 감사 로그'
);
select ok(
  exists (
    select 1 from public.notifications
    where club_id = (select club from tmp_g) and key = 'bylaws.amended'
      and user_id = 'b2222222-2222-4222-8222-222222222222'
  ),
  '회원에게 개정 알림'
);

select test_as_user('b2222222-2222-4222-8222-222222222222');
select is(
  (select public.get_club_bylaw((select club from tmp_g), null)->'version'->>'status'),
  'active',
  '회원은 시행 회칙을 본다'
);
select is(
  (select public.search_bylaws((select club from tmp_g), '친목')->0->>'title'),
  '목적',
  'FR-F07 본문 검색'
);
select is(
  (select jsonb_array_length(public.search_bylaws((select club from tmp_g), ''))),
  0,
  '빈 검색어는 빈 배열'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
select throws_ok(
  $$select public.activate_bylaw((select version from tmp_v))$$,
  'P0001',
  'VALIDATION_FAILED',
  '이미 시행 중인 버전은 다시 시행할 수 없다'
);
select public.save_bylaw_draft(
  (select club from tmp_g),
  '[{"chapter":"제1장 총칙","ord":1,"number":"제1조","title":"목적","body":"친목과 건강"},{"chapter":"제1장 총칙","ord":2,"number":"제2조","title":"명칭","body":"굿샷"},{"chapter":"제2장 회원","ord":3,"number":"제3조","title":"회비","body":"월 1만"}]'::jsonb,
  '회비 조항 추가'
);
reset role;
create temporary table tmp_v2 as
  select id as version from public.bylaw_versions
  where club_id = (select club from tmp_g) and status = 'draft';
grant select on tmp_v2 to authenticated;

select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.activate_bylaw((select version from tmp_v2));
reset role;
select set_config('test.bylaw_club', (select club from tmp_g)::text, true);

select is(
  (select status from public.bylaw_versions where id = (select version from tmp_v)),
  'superseded',
  '이전 시행본은 superseded'
);
select is(
  (select version_no from public.bylaw_versions where id = (select version from tmp_v2)),
  2,
  '두 번째 버전 번호는 2'
);

set local role anon;
select is(
  (select public.preview_bylaw(current_setting('test.bylaw_club')::uuid, '제1조')->>'content_available'),
  'true',
  'anon preview_bylaw: 시행 조 본문'
);
select is(
  (select public.preview_bylaw(current_setting('test.bylaw_club')::uuid, '제1조')->'article'->>'title'),
  '목적',
  'anon preview_bylaw: 조 제목'
);
reset role;

select * from finish();
rollback;

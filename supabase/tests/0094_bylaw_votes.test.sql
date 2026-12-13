-- T-065: 회칙 투표·동의 (FR-F04~F06, TC-DB-BY-02~04, TC-DB-INV-07)
begin;
create extension if not exists pgtap with schema extensions;
select plan(45);

select set_config('app.now', '2026-06-01T00:00:00+00', true);

select ok(
  exists (
    select 1 from public.merge_member_reference_targets()
    where table_name = 'bylaw_ballots' and column_name = 'user_id'
  ),
  '병합 대상에 bylaw_ballots.user_id'
);
select ok(
  exists (
    select 1 from public.merge_member_reference_targets()
    where table_name = 'bylaw_consents' and column_name = 'user_id'
  ),
  '병합 대상에 bylaw_consents.user_id'
);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('a1111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','va@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('b2222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','vb@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('c3333333-3333-4333-8333-333333333333','00000000-0000-0000-0000-000000000000','authenticated','authenticated','vc@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('d4444444-4444-4444-8444-444444444444','00000000-0000-0000-0000-000000000000','authenticated','authenticated','vd@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('e5555555-5555-4555-8555-555555555555','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ve@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());
insert into public.profiles(id, nickname) values
 ('a1111111-1111-4111-8111-111111111111','운영'),
 ('b2222222-2222-4222-8222-222222222222','회원'),
 ('c3333333-3333-4333-8333-333333333333','다른'),
 ('d4444444-4444-4444-8444-444444444444','회원2'),
 ('e5555555-5555-4555-8555-555555555555','가입');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.create_club('투표골프', 'golf', '경기 의정부', 'KR', 'event_first', null);
reset role;
create temporary table tmp_g as select id as club from public.clubs where name = '투표골프';
grant select on tmp_g to authenticated;
insert into public.club_members(club_id, user_id, role, status)
select club, 'b2222222-2222-4222-8222-222222222222', 'member', 'active' from tmp_g;
insert into public.club_members(club_id, user_id, role, status)
select club, 'd4444444-4444-4444-8444-444444444444', 'member', 'active' from tmp_g;

select test_as_user('c3333333-3333-4333-8333-333333333333');
select public.create_club('투표족구', 'jokgu', null, 'KR', 'event_first', null);
reset role;
create temporary table tmp_j as select id as club from public.clubs where name = '투표족구';
grant select on tmp_j to authenticated;

select is(
  (select public._tally_bylaw_vote(5, 3, 2, 0.5, 0.5)->>'passed'),
  'true',
  'TC-DB-BY-02 집계 가결 (찬성 60%)'
);
select is(
  (select public._tally_bylaw_vote(10, 2, 0, 0.5, 0.5)->>'passed'),
  'false',
  'TC-DB-BY-03 집계 정족수 미달'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.save_bylaw_draft(
  (select club from tmp_g),
  '[{"chapter":"제1장 총칙","ord":1,"number":"제1조","title":"목적","body":"친목을 도모한다"}]'::jsonb,
  '첫 회칙'
);
select public.activate_bylaw(
  (select id from public.bylaw_versions where club_id = (select club from tmp_g) and status = 'draft')
);
select public.save_bylaw_draft(
  (select club from tmp_g),
  '[{"chapter":"제1장 총칙","ord":1,"number":"제1조","title":"목적","body":"친목과 건강"}]'::jsonb,
  '개정안'
);
reset role;
create temporary table tmp_v2 as
  select id as version from public.bylaw_versions
  where club_id = (select club from tmp_g) and status = 'draft';
grant select on tmp_v2 to authenticated;

select test_as_user('b2222222-2222-4222-8222-222222222222');
select throws_ok(
  $$select public.open_bylaw_vote(
    (select version from tmp_v2),
    '2026-06-08T00:00:00+00'::timestamptz, 0.5, 0.0)$$,
  '42501', 'FORBIDDEN',
  '회원은 투표를 열지 못한다'
);

select test_as_user('c3333333-3333-4333-8333-333333333333');
select throws_ok(
  $$select public.open_bylaw_vote(
    (select version from tmp_v2),
    '2026-06-08T00:00:00+00'::timestamptz, 0.5, 0.0)$$,
  '42501', 'FORBIDDEN',
  '다른 클럽 운영진은 투표를 열지 못한다'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
select lives_ok(
  $$select public.open_bylaw_vote(
    (select version from tmp_v2),
    '2026-06-08T00:00:00+00'::timestamptz, 0.5, 0.0)$$,
  '운영진 투표 개시'
);
reset role;
create temporary table tmp_vote as
  select id as vote from public.bylaw_votes where club_id = (select club from tmp_g);
grant select on tmp_vote to authenticated;

select is(
  (select status from public.bylaw_versions where id = (select version from tmp_v2)),
  'proposed',
  '투표 개시 후 개정안은 proposed'
);
select ok(
  exists (
    select 1 from public.notifications
    where club_id = (select club from tmp_g) and key = 'bylaws.vote_opened'
      and user_id = 'b2222222-2222-4222-8222-222222222222'
  ),
  '회원에게 투표 알림'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
select throws_ok(
  $$select public.activate_bylaw((select version from tmp_v2))$$,
  'P0001', 'INVALID_STATE',
  '열린 투표가 있으면 바로 시행할 수 없다'
);
select throws_ok(
  $$select public.open_bylaw_vote(
    (select version from tmp_v2),
    '2026-06-09T00:00:00+00'::timestamptz, 0.5, 0.0)$$,
  'P0001', 'INVALID_STATE',
  '클럽당 열린 투표는 하나'
);

select test_as_user('b2222222-2222-4222-8222-222222222222');
select lives_ok(
  $$select public.cast_bylaw_ballot((select vote from tmp_vote), 'yes')$$,
  '회원 찬성'
);
select lives_ok(
  $$select public.cast_bylaw_ballot((select vote from tmp_vote), 'no')$$,
  'TC-DB-BY-04 마감 전 표 덮어쓰기'
);
reset role;
select is(
  (select choice from public.bylaw_ballots
    where vote_id = (select vote from tmp_vote)
      and user_id = 'b2222222-2222-4222-8222-222222222222'),
  'no',
  '덮어쓴 표는 반대'
);

select test_as_user('b2222222-2222-4222-8222-222222222222');
select public.cast_bylaw_ballot((select vote from tmp_vote), 'yes');
select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.cast_bylaw_ballot((select vote from tmp_vote), 'yes');
select test_as_user('d4444444-4444-4444-8444-444444444444');
select public.cast_bylaw_ballot((select vote from tmp_vote), 'no');

select test_as_user('b2222222-2222-4222-8222-222222222222');
select is(
  (select count(*)::int from public.bylaw_ballots
    where vote_id = (select vote from tmp_vote) and user_id <> auth.uid()),
  0,
  '다른 회원 표는 0행'
);
select is(
  (select choice from public.bylaw_ballots
    where vote_id = (select vote from tmp_vote) and user_id = auth.uid()),
  'yes',
  '본인 표는 본다'
);
select is(
  (select (public.get_bylaw_vote_result((select vote from tmp_vote))->>'yes')::int),
  2,
  '집계는 찬성 수만'
);
select is(
  (select (public.get_bylaw_vote_result((select vote from tmp_vote))->>'no')::int),
  1,
  '집계는 반대 수만'
);
select ok(
  not (public.get_bylaw_vote_result((select vote from tmp_vote)) ? 'user_id'),
  '집계에 투표자 식별이 없다'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
select is(
  (select count(*)::int from public.bylaw_ballots
    where vote_id = (select vote from tmp_vote) and user_id <> auth.uid()),
  0,
  '운영진도 다른 회원 표는 0행'
);

select test_as_user('c3333333-3333-4333-8333-333333333333');
select throws_ok(
  $$select public.cast_bylaw_ballot((select vote from tmp_vote), 'yes')$$,
  '42501', 'FORBIDDEN',
  '다른 클럽 회원은 투표하지 못한다'
);
select throws_ok(
  $$select public.get_bylaw_vote_result((select vote from tmp_vote))$$,
  '42501', 'FORBIDDEN',
  '다른 클럽은 집계를 보지 못한다'
);
select is(
  (select count(*)::int from public.bylaw_votes where club_id = (select club from tmp_g)),
  0,
  '다른 클럽은 투표 행을 보지 못한다'
);

select test_as_user('b2222222-2222-4222-8222-222222222222');
select throws_ok(
  $$insert into public.bylaw_votes (club_id, proposal_version_id, closes_at)
    values ((select club from tmp_g), (select version from tmp_v2), '2026-07-01T00:00:00+00')$$,
  '42501',
  'permission denied for table bylaw_votes',
  '클라이언트는 투표를 직접 넣지 못한다'
);
select throws_ok(
  $$insert into public.bylaw_ballots (vote_id, user_id, choice)
    values ((select vote from tmp_vote), 'b2222222-2222-4222-8222-222222222222', 'yes')$$,
  '42501',
  'permission denied for table bylaw_ballots',
  '클라이언트는 표를 직접 넣지 못한다'
);
select throws_ok(
  $$insert into public.bylaw_consents (club_id, user_id, version_id)
    values ((select club from tmp_g), 'b2222222-2222-4222-8222-222222222222', (select version from tmp_v2))$$,
  '42501',
  'permission denied for table bylaw_consents',
  '클라이언트는 동의를 직접 넣지 못한다'
);

reset role;
select set_config('app.now', '2026-06-09T00:00:00+00', true);
select is(public.close_due_bylaw_votes(), 1, '마감된 투표 1건 집계');

select is(
  (select status::text from public.bylaw_votes where id = (select vote from tmp_vote)),
  'passed',
  'TC-DB-BY-02 가결'
);
select is(
  (select status from public.bylaw_versions where id = (select version from tmp_v2)),
  'active',
  'TC-DB-BY-02 새 버전 시행'
);
select is(
  (select status from public.bylaw_versions
    where club_id = (select club from tmp_g) and version_no = 1),
  'superseded',
  'TC-DB-BY-02 이전 버전 superseded'
);

select test_as_user('b2222222-2222-4222-8222-222222222222');
select throws_ok(
  $$select public.cast_bylaw_ballot((select vote from tmp_vote), 'yes')$$,
  'P0001', 'INVALID_STATE',
  'TC-DB-BY-04 마감 후 표 거부'
);
select lives_ok(
  $$select public.consent_bylaw((select version from tmp_v2))$$,
  '회원 개정 동의'
);
select lives_ok(
  $$select public.consent_bylaw((select version from tmp_v2))$$,
  '같은 버전 동의는 멱등'
);
reset role;
select ok(
  exists (
    select 1 from public.bylaw_consents
    where club_id = (select club from tmp_g)
      and user_id = 'b2222222-2222-4222-8222-222222222222'
      and version_id = (select version from tmp_v2)
  ),
  '동의 행이 생긴다'
);

-- 정족수 미달 투표
select set_config('app.now', '2026-06-10T00:00:00+00', true);
select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.save_bylaw_draft(
  (select club from tmp_g),
  '[{"chapter":"제1장 총칙","ord":1,"number":"제1조","title":"목적","body":"세 번째"}]'::jsonb,
  '정족수 테스트'
);
reset role;
create temporary table tmp_v3 as
  select id as version from public.bylaw_versions
  where club_id = (select club from tmp_g) and status = 'draft';
grant select on tmp_v3 to authenticated;
select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.open_bylaw_vote(
  (select version from tmp_v3),
  '2026-06-12T00:00:00+00'::timestamptz, 0.5, 0.8
);
select public.cast_bylaw_ballot(
  (select id from public.bylaw_votes where proposal_version_id = (select version from tmp_v3)),
  'yes'
);
reset role;
select set_config('app.now', '2026-06-13T00:00:00+00', true);
select public.close_due_bylaw_votes();
select is(
  (select status::text from public.bylaw_votes where proposal_version_id = (select version from tmp_v3)),
  'rejected',
  'TC-DB-BY-03 정족수 미달 부결'
);
select is(
  (select status from public.bylaw_versions where id = (select version from tmp_v3)),
  'rejected',
  '부결 개정안은 rejected'
);

-- 가입 시 회칙 동의 (TC-DB-INV-07)
select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.update_club_settings(
  (select club from tmp_g),
  '{"require_bylaw_consent":true}'::jsonb
);
reset role;
select is(
  (select require_bylaw_consent from public.club_settings where club_id = (select club from tmp_g)),
  true,
  '운영진이 가입 시 회칙 동의를 켠다'
);

reset role;
create temporary table tmp_code (code text);
grant select, insert on tmp_code to authenticated;
select test_as_user('a1111111-1111-4111-8111-111111111111');
insert into tmp_code
select (public.create_invite((select club from tmp_g)))->>'code';

select test_as_user('e5555555-5555-4555-8555-555555555555');
select throws_ok(
  $$select public.accept_invite((select code from tmp_code), null, null)$$,
  'P0001', 'VALIDATION_FAILED',
  'TC-DB-INV-07 회칙 버전 없이 가입 거부'
);
select throws_ok(
  $$select public.accept_invite((select code from tmp_code), null, (select version from tmp_v3))$$,
  'P0001', 'VALIDATION_FAILED',
  '시행 중이 아닌 회칙으로는 가입할 수 없다'
);
select lives_ok(
  $$select public.accept_invite((select code from tmp_code), null, (select version from tmp_v2))$$,
  '현행 회칙에 동의하고 가입'
);
reset role;
select ok(
  exists (
    select 1 from public.bylaw_consents
    where user_id = 'e5555555-5555-4555-8555-555555555555'
      and version_id = (select version from tmp_v2)
  ),
  'TC-DB-INV-07 가입 동의 기록'
);

select is(
  (select public.preview_invite((select code from tmp_code))->'bylaw_summary'->>'version_id'),
  (select version from tmp_v2)::text,
  '미리보기에 현행 회칙 요약'
);

reset role;
select ok(
  has_function_privilege('authenticated', 'public.get_bylaw_vote_result(uuid)', 'EXECUTE'),
  'authenticated는 집계 RPC를 실행할 수 있다'
);
select ok(
  not has_function_privilege('anon', 'public.get_bylaw_vote_result(uuid)', 'EXECUTE'),
  'anon은 집계 RPC를 실행할 수 없다'
);
select set_config('request.jwt.claim.sub', '', true);
select throws_ok(
  $$select public.open_bylaw_vote(
    (select version from tmp_v2),
    '2026-06-20T00:00:00+00'::timestamptz, 0.5, 0.0)$$,
  'P0001', 'NOT_AUTHENTICATED',
  '로그인 없이 투표 개시 거부'
);

select * from finish();
rollback;

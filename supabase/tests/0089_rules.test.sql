-- T-060: 규칙 검색 (FR-D01·D02, TC-CORE-RS, RLS P1·P8)
begin;
create extension if not exists pgtap with schema extensions;
select plan(55);

select set_config('app.now', '2026-06-01T00:00:00+00', true);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('a1111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ro@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('b2222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','rm@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('c3333333-3333-4333-8333-333333333333','00000000-0000-0000-0000-000000000000','authenticated','authenticated','rj@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('d4444444-4444-4444-8444-444444444444','00000000-0000-0000-0000-000000000000','authenticated','authenticated','rph@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());
insert into public.profiles(id, nickname) values
 ('a1111111-1111-4111-8111-111111111111','운영'),
 ('b2222222-2222-4222-8222-222222222222','회원'),
 ('c3333333-3333-4333-8333-333333333333','족구'),
 ('d4444444-4444-4444-8444-444444444444','자리');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

-- 초성·동의어 (core와 같은 벡터)
select is(public.hangul_chosung('오비'), 'ㅇㅂ', '오비 초성은 ㅇㅂ');
select is(public.hangul_chosung('페널티 구역'), 'ㅍㄴㅌㄱㅇ', '페널티 구역 초성');
select is(public.hangul_chosung('OB'), 'ob', '라틴은 소문자로 남긴다');
select is(public.hangul_chosung('까'), 'ㄲ', '까의 초성은 ㄲ');
select is((select q from public.normalize_rule_query('오비', 'golf')), 'OB', 'TC-CORE-RS-01 오비는 OB');
select is((select kind from public.normalize_rule_query('오비', 'golf')), 'text', '오비는 글자 검색');
select ok((select via_synonym from public.normalize_rule_query('오비', 'golf')), '오비는 동의어를 탄다');
select is((select q from public.normalize_rule_query('오비', 'jokgu')), '오비', '골프 동의어는 족구에 적용하지 않는다');
select is((select q from public.normalize_rule_query('해저드', 'golf')), '페널티 구역', 'TC-CORE-RS-03 해저드');
select is((select q from public.normalize_rule_query('양파', 'golf')), '더블파', 'TC-CORE-RS-04 양파');
select is((select q from public.normalize_rule_query(' ob ', 'golf')), 'OB', 'TC-CORE-RS-05 공백·대소문자');
select is((select kind from public.normalize_rule_query('ㅇㅂ', 'golf')), 'chosung', 'TC-CORE-RS-02 ㅇㅂ은 초성');
select is((select q from public.normalize_rule_query('ㅇ ㅂ', 'golf')), 'ㅇㅂ', '초성 사이 공백은 붙인다');

insert into public.rule_synonyms(term, canonical, sport) values ('별칭', 'OB', null);
select is((select q from public.normalize_rule_query('별칭', 'jokgu')), 'OB', '종목 없는 동의어는 모든 종목에 적용');

select ok(
  (select count(*) >= 30 from public.rule_articles a join public.rule_sources s on s.id = a.source_id where s.sport = 'golf' and s.edition = '2023'),
  '골프 2023 요약이 30개 이상'
);
select ok(
  (select count(*) >= 30 from public.rule_articles a join public.rule_sources s on s.id = a.source_id where s.sport = 'jokgu'),
  '족구 요약이 30개 이상'
);
select is(
  (select count(*)::int from public.rule_articles where source_id = '11111111-1111-4111-8111-111111111102'),
  0,
  '2028판은 자리만 있고 요약은 없다'
);
select ok(
  (select affects_scoring from public.local_rule_templates where code = 'mulligan'),
  '멀리건 템플릿은 점수에 영향'
);
select ok(
  (select chosung like '%ㅇㅂ%' from public.rule_articles where ref_code = 'Rule 18.2'),
  '오비 조항 초성에 ㅇㅂ이 있다'
);
select throws_ok(
  $$insert into public.rule_articles (source_id, ref_code, title, summary)
    values ('11111111-1111-4111-8111-111111111101', 'Rule 99', '너무 김', repeat('가', 401))$$,
  '23514', null,
  '요약은 400자를 넘길 수 없다'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.create_club('규칙골프', 'golf', '경기 의정부', 'KR', 'event_first', null);
reset role;
create temporary table tmp_g as select id as club from public.clubs where name = '규칙골프';
grant select on tmp_g to authenticated;
insert into public.club_members(club_id, user_id, role, status)
select club, 'b2222222-2222-4222-8222-222222222222', 'member', 'active' from tmp_g;

select test_as_user('c3333333-3333-4333-8333-333333333333');
select public.create_club('규칙족구', 'jokgu', null, 'KR', 'event_first', null);
reset role;
create temporary table tmp_j as select id as club from public.clubs where name = '규칙족구';
grant select on tmp_j to authenticated;

insert into public.local_rules (club_id, title, body, related_article_id, updated_by, is_active)
select g.club, '우리 클럽 오비', '흰 선 밖(OB)은 벌타 후 드롭한다.', a.id,
       'a1111111-1111-4111-8111-111111111111', true
from tmp_g g
join public.rule_articles a on a.ref_code = 'Rule 18.2';
insert into public.local_rules (club_id, title, body, updated_by, is_active)
select club, '더블파 상한', '양파라고도 부른다. 그 타수에서 홀을 멈춘다.',
       'a1111111-1111-4111-8111-111111111111', true
from tmp_g;
insert into public.local_rules (club_id, title, body, updated_by, is_active)
select club, '숨긴 오비', 'OB지만 검색에 나오면 안 된다.',
       'd4444444-4444-4444-8444-444444444444', false
from tmp_g;
insert into public.local_rule_history (rule_id, version, snapshot, changed_by)
select id, 1, '{"title":"우리 클럽 오비"}'::jsonb, 'd4444444-4444-4444-8444-444444444444'
from public.local_rules where title = '우리 클럽 오비';

select throws_ok(
  $$insert into public.local_rules (club_id, title, body, scope)
    select club, '잘못된 범위', '본문', '{nope}' from tmp_g$$,
  '23514', null,
  '적용 범위가 아니면 거절'
);

select test_as_user('b2222222-2222-4222-8222-222222222222');
select is(
  (select source from public.search_rules((select club from tmp_g), '오비', 'golf') limit 1),
  'local',
  '우리 클럽 규칙이 공식 규칙보다 먼저'
);
select is(
  (select overrides_official from public.search_rules((select club from tmp_g), '오비', 'golf')
    where title = '우리 클럽 오비'),
  true,
  '공식 조항을 가리키면 다르게 적용'
);
select ok(
  exists (
    select 1 from public.search_rules((select club from tmp_g), '오비', 'golf')
    where source = 'official' and ref_code = 'Rule 18.2' and edition = '2023'
  ),
  '오비 검색에 2023 공식 조항이 있다'
);
select ok(
  exists (
    select 1 from public.search_rules((select club from tmp_g), 'ㅇㅂ', 'golf')
    where title like '%오비%'
  ),
  '초성 ㅇㅂ으로 오비 항목을 찾는다'
);
select ok(
  exists (
    select 1 from public.search_rules((select club from tmp_g), '해저드', 'golf')
    where ref_code = 'Rule 17.1'
  ),
  '해저드는 페널티 구역 조항'
);
select is(
  (select source from public.search_rules((select club from tmp_g), '양파', 'golf') limit 1),
  'local',
  '양파는 더블파 로컬 규칙이 먼저'
);
select ok(
  exists (
    select 1 from public.search_rules((select club from tmp_g), '양파', 'golf')
    where source = 'official' and ref_code = 'Rule 21.2'
  ),
  '양파 검색에 공식 점수 상한도 있다'
);
select ok(
  exists (
    select 1 from public.search_rules((select club from tmp_g), ' ob ', 'golf')
    where ref_code = 'Rule 18.2'
  ),
  '공백이 섞인 ob도 OB 조항'
);
select ok(
  exists (
    select 1 from public.search_rules((select club from tmp_g), 'mulligan', 'golf')
    where ref_code = 'Rule 1.3'
  ),
  '멀리건은 공식 규칙이 아니라는 요약으로 연결'
);
select ok(
  not exists (
    select 1 from public.search_rules((select club from tmp_g), '오비', 'golf')
    where title = '숨긴 오비'
  ),
  '끈 로컬 규칙은 검색되지 않는다'
);
select ok(
  (select bool_and(char_length(snippet) <= 140) from public.search_rules((select club from tmp_g), '오비', 'golf')),
  'snippet은 140자 이하'
);
select is(
  (select count(*)::int from public.search_rules((select club from tmp_g), '   ', 'golf')),
  0,
  '빈 검색어는 결과가 없다'
);
select is(
  (select count(*)::int from public.search_rules((select club from tmp_g), '오비', 'golf') where edition = '2028'),
  0,
  '시행 전 2028판은 검색되지 않는다'
);

select test_as_user('c3333333-3333-4333-8333-333333333333');
select is(
  (select count(*)::int from public.search_rules((select club from tmp_j), '오비', null) where ref_code = 'Rule 18.2'),
  0,
  '족구 클럽 검색은 골프 OB 조항을 섞지 않는다'
);
select ok(
  exists (
    select 1 from public.search_rules((select club from tmp_j), '서비스', 'jokgu')
    where ref_code = '제21조'
  ),
  '서비스는 서브 조항'
);
select ok(
  exists (
    select 1 from public.search_rules(null, '오비', 'golf') where ref_code = 'Rule 18.2'
  ),
  '클럽 없이 공식 규칙만 찾는다'
);
select throws_ok(
  $$select * from public.search_rules((select club from tmp_g), '오비', 'golf')$$,
  'P0001', 'FORBIDDEN',
  '다른 클럽 규칙은 검색할 수 없다'
);
select is(
  (select count(*)::int from public.local_rules),
  0,
  '다른 클럽 회원은 로컬 규칙을 읽지 못한다'
);

select test_as_user('b2222222-2222-4222-8222-222222222222');
select ok((select count(*) >= 1 from public.local_rules), '회원은 우리 클럽 로컬 규칙을 읽는다');
select ok((select count(*) >= 20 from public.rule_synonyms), '로그인한 사용자는 동의어를 읽는다');
select ok((select count(*) >= 1 from public.local_rule_history), '회원은 우리 클럽 이력을 읽는다');
select throws_ok(
  $$insert into public.rule_articles (source_id, ref_code, title, summary)
    values ('11111111-1111-4111-8111-111111111101', 'Rule 98', '몰래', '요약')$$,
  '42501', null,
  '회원은 공식 규칙을 직접 넣지 못한다'
);
select throws_ok(
  $$insert into public.local_rules (club_id, title, body)
    select club, '몰래', '본문' from tmp_g$$,
  '42501', null,
  '회원은 로컬 규칙을 직접 넣지 못한다'
);
select throws_ok(
  $$update public.rule_articles set title = '바꿈' where ref_code = 'Rule 18.2'$$,
  '42501', null,
  '회원은 공식 규칙을 고치지 못한다'
);
select throws_ok(
  $$delete from public.local_rules where title = '우리 클럽 오비'$$,
  '42501', null,
  '회원은 로컬 규칙을 지우지 못한다'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
select throws_ok(
  $$insert into public.local_rules (club_id, title, body)
    select club, '운영진몰래', '본문' from tmp_g$$,
  '42501', null,
  '운영진도 로컬 규칙 직접 쓰기는 없다'
);

select throws_ok(
  $$select public.search_rules(null, repeat('가', 81), 'golf')$$,
  'P0001', 'VALIDATION_FAILED',
  '너무 긴 검색어는 거절'
);

reset role;
select set_config('app.now', '2028-06-01T00:00:00+00', true);
select test_as_user('b2222222-2222-4222-8222-222222222222');
select is(
  (select count(*)::int from public.search_rules((select club from tmp_g), '오비', 'golf') where edition = '2023'),
  0,
  '시행이 끝난 2023판은 검색되지 않는다'
);

reset role;
select set_config('request.jwt.claim.sub', '', true);
select throws_ok(
  $$select public.search_rules(null, '오비', 'golf')$$,
  'P0001', 'NOT_AUTHENTICATED',
  '로그인 없이는 규칙을 검색하지 못한다'
);

reset role;
set local role anon;
select throws_ok(
  $$select count(*) from public.rule_articles$$,
  '42501', null,
  'anon은 공식 규칙을 읽지 못한다'
);
reset role;

-- 병합: 확인 시각은 더 늦은 쪽, 작성자·이력은 실제 계정으로
insert into public.local_rule_acks (club_id, user_id, acked_version_at)
select club, 'b2222222-2222-4222-8222-222222222222', '2026-01-01T00:00:00Z' from tmp_g;
insert into public.local_rule_acks (club_id, user_id, acked_version_at)
select club, 'd4444444-4444-4444-8444-444444444444', '2026-05-01T00:00:00Z' from tmp_g;
select public.merge_member_references(
  'd4444444-4444-4444-8444-444444444444',
  'b2222222-2222-4222-8222-222222222222'
);
select is(
  (select updated_by from public.local_rules where title = '숨긴 오비'),
  'b2222222-2222-4222-8222-222222222222'::uuid,
  '병합하면 로컬 규칙 작성자가 실제 계정으로 바뀐다'
);
select is(
  (select changed_by from public.local_rule_history where rule_id = (
    select id from public.local_rules where title = '우리 클럽 오비'
  )),
  'b2222222-2222-4222-8222-222222222222'::uuid,
  '병합하면 이력의 변경자도 바뀐다'
);
select is(
  (select count(*)::int from public.local_rule_acks where club_id = (select club from tmp_g)),
  1,
  '같은 클럽 확인은 한 줄로 합친다'
);
select is(
  (select acked_version_at from public.local_rule_acks where club_id = (select club from tmp_g)),
  '2026-05-01T00:00:00Z'::timestamptz,
  '확인 시각은 더 늦은 쪽을 남긴다'
);

select * from finish();
rollback;

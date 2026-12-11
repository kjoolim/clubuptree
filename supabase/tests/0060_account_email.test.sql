-- T-010d 이메일로 한 계정 (FR-A34, 08_TEST_PLAN 4.2-1 TC-AUTH-03~09)
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

-- A: 이메일 인증번호 가입(a@x.com) · K: 카카오(이메일 인증 여부는 kakao_email_checks로)
-- N: 이메일 없는 카카오 · C: 카카오 identity 이메일이 A와 같고 계정 이메일은 비어 있음(자동 연결 안 된 새 계정)
-- M: A 클럽 회원(m@x.com)
insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('a1111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','A@X.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('b2222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','k@x.com',null,now(),'{"provider":"kakao"}'::jsonb,'{}'::jsonb,now(),now()),
 ('c3333333-3333-4333-8333-333333333333','00000000-0000-0000-0000-000000000000','authenticated','authenticated',null,null,null,'{"provider":"kakao"}'::jsonb,'{}'::jsonb,now(),now()),
 ('d4444444-4444-4444-8444-444444444444','00000000-0000-0000-0000-000000000000','authenticated','authenticated',null,null,null,'{"provider":"kakao"}'::jsonb,'{}'::jsonb,now(),now()),
 ('e5555555-5555-4555-8555-555555555555','00000000-0000-0000-0000-000000000000','authenticated','authenticated','m@x.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());

insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
values
 ('a1111111-1111-4111-8111-111111111111','a1111111-1111-4111-8111-111111111111','{"sub":"a1111111-1111-4111-8111-111111111111","email":"A@X.com","email_verified":false}'::jsonb,'email',now(),now(),now()),
 ('kakao-k','b2222222-2222-4222-8222-222222222222','{"sub":"kakao-k","email":"k@x.com","email_verified":true}'::jsonb,'kakao',now(),now(),now()),
 ('kakao-n','c3333333-3333-4333-8333-333333333333','{"sub":"kakao-n"}'::jsonb,'kakao',now(),now(),now()),
 ('kakao-c','d4444444-4444-4444-8444-444444444444','{"sub":"kakao-c","email":"a@x.com","email_verified":true}'::jsonb,'kakao',now(),now(),now()),
 ('e5555555-5555-4555-8555-555555555555','e5555555-5555-4555-8555-555555555555','{"sub":"e5555555-5555-4555-8555-555555555555","email":"m@x.com"}'::jsonb,'email',now(),now(),now());

insert into public.profiles(id, nickname) values
 ('a1111111-1111-4111-8111-111111111111','운영'),
 ('b2222222-2222-4222-8222-222222222222','카카오'),
 ('c3333333-3333-4333-8333-333333333333','이메일없음'),
 ('d4444444-4444-4444-8444-444444444444','새계정'),
 ('e5555555-5555-4555-8555-555555555555','회원');

create or replace function test_as(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

-- TC-AUTH-08 · 이메일 인증번호 계정
select test_as('a1111111-1111-4111-8111-111111111111');
select is(public.account_status() ->> 'email', 'a@x.com', 'TC-AUTH-08 대문자 이메일도 소문자로 같은 이메일');
select is((public.account_status() ->> 'email_verified')::boolean, true, '이메일 인증번호 계정은 인증된 이메일');
select is(public.account_status() -> 'providers', '["email"]'::jsonb, '연결된 수단은 email');
select is(public.account_status() -> 'conflict', 'null'::jsonb, '원래 계정에는 충돌이 없다');
reset role;

-- TC-AUTH-03 · 카카오 미인증 → GoTrue 값(email_verified true)이 아니라 카카오 결과로 '미확인'
set local role service_role;
select is(public.kakao_exchange_check('kakao-k','k@x.com',false,null) -> 'conflict', 'false'::jsonb,
  '같은 이메일 계정이 없으면 미인증이어도 로그인은 막지 않는다');
reset role;
select test_as('b2222222-2222-4222-8222-222222222222');
select is((public.account_status() ->> 'email_verified')::boolean, false, 'TC-AUTH-03 카카오 미인증이면 이메일 미확인');
reset role;
set local role service_role;
select public.kakao_exchange_check('kakao-k','k@x.com',true,null);
reset role;
select test_as('b2222222-2222-4222-8222-222222222222');
select is((public.account_status() ->> 'email_verified')::boolean, true, '카카오가 인증·유효로 주면 인증된 이메일');
reset role;

-- TC-AUTH-04 · 이메일 없는 카카오 계정도 그대로 쓴다
select test_as('c3333333-3333-4333-8333-333333333333');
select is((public.account_status() ->> 'needs_email')::boolean, true, 'TC-AUTH-04 이메일 없으면 needs_email');
select is((public.account_status() ->> 'email_verified')::boolean, false, '이메일 없으면 미확인');
reset role;

-- TC-AUTH-05 · 카카오 미인증 이메일이 다른 계정과 겹치면 conflict(수단 이름만)
set local role service_role;
select is(public.kakao_exchange_check('kakao-new','A@x.COM',false,null),
  '{"conflict": true, "providers": ["email"]}'::jsonb,
  'TC-AUTH-05 미인증 카카오 이메일이 다른 계정 것이면 conflict, 그 계정 id·닉네임 없음');
select is(public.kakao_exchange_check('kakao-new','a@x.com',true,null) -> 'conflict', 'false'::jsonb,
  '카카오 인증 이메일은 GoTrue 자동 연결에 맡긴다(conflict 아님)');
select is(public.kakao_exchange_check('kakao-new','a@x.com',false,'a1111111-1111-4111-8111-111111111111') -> 'conflict', 'false'::jsonb,
  '그 이메일 계정 본인이 연결하려는 경우(link)는 conflict 아님');
select is(public.kakao_exchange_check('kakao-k','a@x.com',false,null) -> 'conflict', 'false'::jsonb,
  '이미 가입한 카카오 회원은 그 계정으로 로그인(연결 판단 없음)');
select is((select email_verified from public.kakao_email_checks where kakao_sub = 'kakao-new'), false,
  '마지막 카카오 확인 결과가 기록된다');
reset role;

-- 자동 연결 안 된 새 계정 C → /account-link
select test_as('d4444444-4444-4444-8444-444444444444');
select is(public.account_status() -> 'conflict', '{"providers": ["email"]}'::jsonb,
  '같은 이메일 계정이 따로 있으면 conflict에 그 계정 수단 이름만');
reset role;

-- TC-AUTH-06 · account-cleanup 판정
set local role service_role;
select is(public.account_cleanup_check('d4444444-4444-4444-8444-444444444444'), 'ok', '빈 새 계정은 삭제 가능');
select is(public.account_cleanup_check('a1111111-1111-4111-8111-111111111111'), 'no_conflict', '충돌 없는 계정은 삭제 대상 아님');
reset role;

select test_as('a1111111-1111-4111-8111-111111111111');
select public.create_club('이메일족구','jokgu',null,'KR','event_first',null);
reset role;
insert into club_members(club_id, user_id, role, status)
select id, 'd4444444-4444-4444-8444-444444444444', 'member', 'left' from clubs where name = '이메일족구';
set local role service_role;
select is(public.account_cleanup_check('d4444444-4444-4444-8444-444444444444'), 'not_empty',
  'TC-AUTH-06 클럽 가입 기록이 있으면 not_empty');
reset role;

-- 권한: 서버 전용 함수·테이블
select ok(not has_function_privilege('authenticated', 'public.kakao_exchange_check(text,text,boolean,uuid)', 'EXECUTE'),
  'authenticated는 kakao_exchange_check 실행 불가');
select ok(not has_function_privilege('authenticated', 'public.account_cleanup_check(uuid)', 'EXECUTE'),
  'authenticated는 account_cleanup_check 실행 불가');
select ok(not has_function_privilege('anon', 'public.account_status()', 'EXECUTE'), 'anon은 account_status 실행 불가');
select ok(not has_table_privilege('authenticated', 'public.kakao_email_checks', 'SELECT'), 'authenticated는 kakao_email_checks 못 읽음');

-- TC-AUTH-09 · 이메일은 본인만: public 스키마 어디에도 이메일 컬럼이 없고, 운영진 회원 목록에도 없다
select is_empty(
  $$ select table_name || '.' || column_name from information_schema.columns
     where table_schema = 'public' and column_name ~* '(^|_)e?mail$' $$,
  'TC-AUTH-09 public 테이블·뷰에 이메일 컬럼 없음'
);
insert into club_members(club_id, user_id, role, status)
select id, 'e5555555-5555-4555-8555-555555555555', 'member', 'active' from clubs where name = '이메일족구';
select test_as('a1111111-1111-4111-8111-111111111111');
select ok(
  public.list_club_members((select id from clubs where name = '이메일족구'))::text !~* '@x\.com',
  'TC-AUTH-09 운영진 회원 목록 응답에 이메일 없음'
);
reset role;

select * from finish();
rollback;

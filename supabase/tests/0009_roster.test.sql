-- T-019: TC-DB-RS-01·02·04·05 (+ merge smoke)
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

-- TC-DB-RS-04: user_id 열이 merge 목록에 포함 (베이스 테이블만. 뷰는 원본 행을 갱신)
select is(
  (
    select count(*)::int
    from information_schema.columns c
    join information_schema.tables t
      on t.table_schema = c.table_schema
     and t.table_name = c.table_name
    where c.table_schema = 'public'
      and t.table_type = 'BASE TABLE'
      and c.column_name = 'user_id'
      and c.table_name not in (
        select table_name from public.merge_member_reference_targets() where column_name = 'user_id'
      )
  ),
  0,
  'TC-DB-RS-04 public.*.user_id 전부 merge 목록에 있음'
);

-- 다른 user 참조 열도 목록에 있는지 (removed_by 등) — 목록 자체 non-empty
select ok(
  (select count(*) > 5 from public.merge_member_reference_targets()),
  'merge 대상 목록이 비어 있지 않음'
);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('a1111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','o@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('b2222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','m@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('e5555555-5555-4555-8555-555555555555','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ph@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('f6666666-6666-4666-8666-666666666666','00000000-0000-0000-0000-000000000000','authenticated','authenticated','claim@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());

insert into public.profiles(id,nickname,is_placeholder) values
 ('a1111111-1111-4111-8111-111111111111','o',false),
 ('b2222222-2222-4222-8222-222222222222','m',false),
 ('e5555555-5555-4555-8555-555555555555','명부회원',true),
 ('f6666666-6666-4666-8666-666666666666','claimer',false);

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.create_club('명부테스트','golf',null,'KR','event_first','{"operation_mode":"roster"}'::jsonb);

-- create_invite는 명부 클럽에서 거부되므로 코드 행만 직접 넣는다
reset role;
insert into public.invites (club_id, code, created_by)
select id, 'RS0101', 'a1111111-1111-4111-8111-111111111111' from clubs where name='명부테스트';
select test_as_user('f6666666-6666-4666-8666-666666666666');
select throws_ok(
  $$select public.accept_invite('RS0101')$$,
  'P0001', 'INVITE_INVALID', 'TC-DB-RS-01 명부 운영은 초대 가입 불가'
);

reset role;
insert into public.club_members(club_id,user_id,role,status,display_name)
select id,'e5555555-5555-4555-8555-555555555555','member','active','명부회원' from clubs where name='명부테스트';
reset role;
insert into public.member_private(club_id,user_id,birth_year,updated_by)
select id,'e5555555-5555-4555-8555-555555555555',1960,'a1111111-1111-4111-8111-111111111111' from clubs where name='명부테스트';

-- TC-DB-RS-02 member_private 본인/타인
reset role;
insert into public.club_members(club_id,user_id,role,status)
select id,'b2222222-2222-4222-8222-222222222222','member','active' from clubs where name='명부테스트';
select test_as_user('b2222222-2222-4222-8222-222222222222');
select is(
  (select count(*)::int from member_private
    where club_id=(select id from clubs where name='명부테스트')
      and user_id='e5555555-5555-4555-8555-555555555555'),
  0,
  'TC-DB-RS-02 일반 회원은 타인 member_private 0행'
);

-- TC-DB-RS-05: 이미 회원인 사람이 연결 링크를 쓰면 거부. 토큰은 반환 URL에 있다.
select test_as_user('a1111111-1111-4111-8111-111111111111');
create temporary table tmp_link (url text);
insert into tmp_link
select (public.create_roster_link(
  (select id from clubs where name='명부테스트'),
  'e5555555-5555-4555-8555-555555555555',
  7
))->>'url';
select test_as_user('b2222222-2222-4222-8222-222222222222');
select throws_ok(
  'select public.claim_roster_member(' || quote_literal(substring((select url from tmp_link) from '[^/]+$')) || ')',
  'P0001',
  'ROSTER_CLAIM_INVALID',
  'TC-DB-RS-05 이미 같은 클럽 회원'
);
select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.merge_member_references('e5555555-5555-4555-8555-555555555555','f6666666-6666-4666-8666-666666666666');
-- profiles RLS는 본인 행만 보이므로 검증은 role 리셋 후
reset role;
select is(
  (select merged_into from profiles where id='e5555555-5555-4555-8555-555555555555'),
  'f6666666-6666-4666-8666-666666666666'::uuid,
  'merge 후 merged_into 기록'
);

select * from finish();
rollback;

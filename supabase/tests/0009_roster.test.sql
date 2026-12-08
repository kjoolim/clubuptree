-- T-019: TC-DB-RS-01·02·04·05 + claim inactive + merge ACL
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

-- TC-DB-RS-04: profiles(id)·auth.users를 가리키는 FK 열이 모두 merge 목록에 있음
-- profiles.id(본인 PK → auth.users)는 병합 대상이 아님
select is(
  (
    select count(*)::int
    from pg_constraint c
    join pg_class rel on rel.oid = c.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    join lateral unnest(c.conkey) with ordinality as cols(attnum, ord) on true
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = cols.attnum
    join pg_class frel on frel.oid = c.confrelid
    join pg_namespace fnsp on fnsp.oid = frel.relnamespace
    where c.contype = 'f'
      and nsp.nspname = 'public'
      and (
        (fnsp.nspname = 'public' and frel.relname = 'profiles' and (
          select fa.attname from unnest(c.confkey) with ordinality as fcols(attnum, ord)
          join pg_attribute fa on fa.attrelid = c.confrelid and fa.attnum = fcols.attnum
          where fcols.ord = cols.ord
        ) = 'id')
        or (fnsp.nspname = 'auth' and frel.relname = 'users')
      )
      and not (rel.relname = 'profiles' and a.attname = 'id')
      and not exists (
        select 1 from public.merge_member_reference_targets() t
        where t.table_name = rel.relname and t.column_name = a.attname
      )
  ),
  0,
  'TC-DB-RS-04 profiles/auth.users FK 열이 merge 목록에 있음'
);

select ok(
  (select count(*) > 5 from public.merge_member_reference_targets()),
  'merge 대상 목록이 비어 있지 않음'
);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('a1111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','o@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('b2222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','m@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('e5555555-5555-4555-8555-555555555555','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ph@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('f6666666-6666-4666-8666-666666666666','00000000-0000-0000-0000-000000000000','authenticated','authenticated','claim@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('c7777777-7777-4777-8777-777777777777','00000000-0000-0000-0000-000000000000','authenticated','authenticated','left@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('d8888888-8888-4888-8888-888888888888','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ph2@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('e9999999-9999-4999-8999-999999999999','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ban@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('aa101010-1010-4010-8010-101010101010','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ph3@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());

insert into public.profiles(id,nickname,is_placeholder) values
 ('a1111111-1111-4111-8111-111111111111','o',false),
 ('b2222222-2222-4222-8222-222222222222','m',false),
 ('e5555555-5555-4555-8555-555555555555','명부회원',true),
 ('f6666666-6666-4666-8666-666666666666','claimer',false),
 ('c7777777-7777-4777-8777-777777777777','leftuser',false),
 ('d8888888-8888-4888-8888-888888888888','명부admin',true),
 ('e9999999-9999-4999-8999-999999999999','blocked',false),
 ('aa101010-1010-4010-8010-101010101010','명부blocked',true);

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

-- 클라이언트가 merge_member_references를 직접 호출하면 권한 거부
select test_as_user('a1111111-1111-4111-8111-111111111111');
select throws_ok(
  $$select public.merge_member_references('e5555555-5555-4555-8555-555555555555','f6666666-6666-4666-8666-666666666666')$$,
  '42501',
  null,
  'authenticated는 merge_member_references 실행 불가'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.create_club('명부테스트','golf',null,'KR','event_first','{"operation_mode":"roster"}'::jsonb);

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
insert into public.member_private(club_id,user_id,birth_year,updated_by)
select id,'e5555555-5555-4555-8555-555555555555',1960,'a1111111-1111-4111-8111-111111111111' from clubs where name='명부테스트';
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

-- TC-DB-RS-05: 이미 활성 회원
select test_as_user('a1111111-1111-4111-8111-111111111111');
create temporary table tmp_link (label text primary key, url text);
insert into tmp_link
select 'active', (public.create_roster_link(
  (select id from clubs where name='명부테스트'),
  'e5555555-5555-4555-8555-555555555555',
  7
))->>'url';
select test_as_user('b2222222-2222-4222-8222-222222222222');
select throws_ok(
  'select public.claim_roster_member(' || quote_literal(substring((select url from tmp_link where label='active') from '[^/]+$')) || ')',
  'P0001',
  'ROSTER_CLAIM_INVALID',
  'TC-DB-RS-05 이미 같은 클럽 회원'
);

-- left 후 claim: 명부 역할·표시 이름 유지, active
reset role;
insert into public.club_members(club_id,user_id,role,status,display_name)
select id,'d8888888-8888-4888-8888-888888888888','admin','active','명부admin' from clubs where name='명부테스트';
insert into public.club_members(club_id,user_id,role,status,display_name,left_at)
select id,'c7777777-7777-4777-8777-777777777777','member','left','옛이름',now() from clubs where name='명부테스트';
select test_as_user('a1111111-1111-4111-8111-111111111111');
insert into tmp_link
select 'left', (public.create_roster_link(
  (select id from clubs where name='명부테스트'),
  'd8888888-8888-4888-8888-888888888888',
  7
))->>'url';
select test_as_user('c7777777-7777-4777-8777-777777777777');
select lives_ok(
  'select public.claim_roster_member(' || quote_literal(substring((select url from tmp_link where label='left') from '[^/]+$')) || ')',
  'left 후 claim 성공'
);
reset role;
select is(
  (select status::text from club_members
    where user_id='c7777777-7777-4777-8777-777777777777'
      and club_id=(select id from clubs where name='명부테스트')),
  'active',
  'left 후 claim → active'
);
select is(
  (select role::text from club_members
    where user_id='c7777777-7777-4777-8777-777777777777'
      and club_id=(select id from clubs where name='명부테스트')),
  'admin',
  'left 후 claim → 명부 역할 유지'
);
select is(
  (select display_name from club_members
    where user_id='c7777777-7777-4777-8777-777777777777'
      and club_id=(select id from clubs where name='명부테스트')),
  '명부admin',
  'left 후 claim → 명부 표시 이름 유지'
);

-- rejoin_blocked claim → REJOIN_BLOCKED
reset role;
insert into public.club_members(club_id,user_id,role,status,display_name)
select id,'aa101010-1010-4010-8010-101010101010','member','active','명부blocked' from clubs where name='명부테스트';
insert into public.club_members(club_id,user_id,role,status,rejoin_blocked)
select id,'e9999999-9999-4999-8999-999999999999','member','banned',true from clubs where name='명부테스트';
select test_as_user('a1111111-1111-4111-8111-111111111111');
insert into tmp_link
select 'blocked', (public.create_roster_link(
  (select id from clubs where name='명부테스트'),
  'aa101010-1010-4010-8010-101010101010',
  7
))->>'url';
select test_as_user('e9999999-9999-4999-8999-999999999999');
select throws_ok(
  'select public.claim_roster_member(' || quote_literal(substring((select url from tmp_link where label='blocked') from '[^/]+$')) || ')',
  'P0001',
  'REJOIN_BLOCKED',
  '차단된 회원 claim → REJOIN_BLOCKED'
);

-- merge smoke: reset role (소유자) 후에만 직접 호출
reset role;
select public.merge_member_references(
  'e5555555-5555-4555-8555-555555555555',
  'f6666666-6666-4666-8666-666666666666'
);
select is(
  (select merged_into from profiles where id='e5555555-5555-4555-8555-555555555555'),
  'f6666666-6666-4666-8666-666666666666'::uuid,
  'merge 후 merged_into 기록'
);

select * from finish();
rollback;

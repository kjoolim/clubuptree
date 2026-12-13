-- T-130: 배드민턴 종목·설정·급수 (FR-I01·I02)
begin;
create extension if not exists pgtap with schema extensions;
select plan(23);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('a1111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','o@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('b2222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','m@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('c3333333-3333-4333-8333-333333333333','00000000-0000-0000-0000-000000000000','authenticated','authenticated','x@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());
insert into public.profiles(id,nickname) values
 ('a1111111-1111-4111-8111-111111111111','o'),
 ('b2222222-2222-4222-8222-222222222222','m'),
 ('c3333333-3333-4333-8333-333333333333','x');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.create_club('배드민턴클럽','badminton',null,'KR','event_first',null);
select public.create_club('남의클럽','jokgu',null,'KR','event_first',null);
reset role;

create temporary table tmp_c as
  select
    (select id from clubs where name='배드민턴클럽') as bm,
    (select id from clubs where name='남의클럽') as other;
grant select on tmp_c to authenticated;

insert into club_members(club_id,user_id,role,status)
select bm, 'b2222222-2222-4222-8222-222222222222', 'member', 'active' from tmp_c;

-- 기본 bm_* 설정
select results_eq(
  $$select cardinality(bm_grades), bm_formats->0->>'id', bm_rules->>'max_grade_gap'
    from club_settings where club_id = (select bm from tmp_c)$$,
  $$values (7, '25x1', '1')$$,
  '배드민턴 클럽 기본 급수·방식·규칙'
);

-- 다른 클럽 회원은 member_grades를 못 읽음
select test_as_user('c3333333-3333-4333-8333-333333333333');
select is_empty(
  $$select 1 from member_grades where club_id = (select bm from tmp_c)$$,
  '다른 클럽 회원은 member_grades 조회 불가'
);

-- 일반 회원은 설정·급수 쓰기 거부
select test_as_user('b2222222-2222-4222-8222-222222222222');
select throws_ok(
  $$select public.update_club_settings((select bm from tmp_c), '{"bm_grades":["A","B"]}')$$,
  'P0001', 'FORBIDDEN', '일반 회원은 bm_grades 변경 불가'
);
select throws_ok(
  $$select public.set_member_grade((select bm from tmp_c), 'b2222222-2222-4222-8222-222222222222', 'A', null)$$,
  'P0001', 'FORBIDDEN', '일반 회원은 급수 지정 불가'
);

-- 운영진: 방식·급수·규칙 저장
select test_as_user('a1111111-1111-4111-8111-111111111111');
select lives_ok(
  $$select public.update_club_settings((select bm from tmp_c),
    '{"bm_grades":["S","A","B"],"bm_formats":[{"id":"21x1","label":"21점 1게임","points":21,"games_to_win":1,"deuce_cap":30}],
      "bm_rules":{"queue_modes":["solo","pair"],"max_grade_gap":2,"max_consecutive":3,
        "call_timeout_min":5,"game_overtime_min":30,"auto_close_hours":3,"require_score":true}}')$$,
  '운영진은 bm_* 설정 가능'
);
reset role;
select results_eq(
  $$select bm_grades, bm_formats->0->>'id', (bm_rules->>'require_score')::boolean
    from club_settings where club_id = (select bm from tmp_c)$$,
  $$values ('{S,A,B}'::text[], '21x1', true)$$,
  '바꾼 bm_* 값이 저장된다'
);

-- 검증 실패
select test_as_user('a1111111-1111-4111-8111-111111111111');
select throws_ok(
  $$select public.update_club_settings((select bm from tmp_c), '{"bm_grades":[]}')$$,
  'P0001', 'VALIDATION_FAILED', '빈 급수 목록 거부'
);
select throws_ok(
  $$select public.update_club_settings((select bm from tmp_c), '{"bm_grades":["A","A"]}')$$,
  'P0001', 'VALIDATION_FAILED', '중복 급수 거부'
);
select throws_ok(
  $$select public.update_club_settings((select bm from tmp_c),
    '{"bm_formats":[{"id":"x","label":"x","points":0,"games_to_win":1}]}')$$,
  'P0001', 'VALIDATION_FAILED', 'points 범위 밖 거부'
);
select throws_ok(
  $$select public.update_club_settings((select bm from tmp_c),
    '{"bm_rules":{"queue_modes":["solo"],"max_grade_gap":1,"max_consecutive":2,
      "call_timeout_min":3,"game_overtime_min":25,"auto_close_hours":2,"require_score":"yes"}}')$$,
  'P0001', 'VALIDATION_FAILED', 'require_score 비불리언 거부'
);

-- 회원 급수 지정
select lives_ok(
  $$select public.set_member_grade((select bm from tmp_c),
    'b2222222-2222-4222-8222-222222222222', 'A', '화성 A')$$,
  '운영진이 회원 급수를 지정한다'
);
select throws_ok(
  $$select public.set_member_grade((select bm from tmp_c),
    'b2222222-2222-4222-8222-222222222222', 'C', null)$$,
  'P0001', 'VALIDATION_FAILED', '클럽 급수에 없는 값은 거부'
);
reset role;

select results_eq(
  $$select grade, region_note from member_grades
    where club_id = (select bm from tmp_c)
      and user_id = 'b2222222-2222-4222-8222-222222222222'$$,
  $$values ('A', '화성 A')$$,
  '급수·지역 메모가 저장된다'
);

-- 회원은 같은 클럽 급수를 읽는다
select test_as_user('b2222222-2222-4222-8222-222222222222');
select results_eq(
  $$select grade from member_grades where club_id = (select bm from tmp_c)$$,
  $$values ('A')$$,
  '클럽 회원은 member_grades를 읽는다'
);

-- 직접 insert 불가 (grant 없음)
select throws_ok(
  $$insert into member_grades(club_id,user_id,grade)
    values ((select bm from tmp_c),'b2222222-2222-4222-8222-222222222222','B')$$,
  '42501', null, 'authenticated는 member_grades 직접 insert 불가'
);

-- 급수 삭제로 비움
select test_as_user('a1111111-1111-4111-8111-111111111111');
select lives_ok(
  $$select public.set_member_grade((select bm from tmp_c),
    'b2222222-2222-4222-8222-222222222222', null, null)$$,
  '급수 null이면 행 삭제'
);
reset role;
select is_empty(
  $$select 1 from member_grades where club_id = (select bm from tmp_c)$$,
  '급수 삭제 후 행 없음'
);

-- 급수가 있으면 종목 잠금
select test_as_user('a1111111-1111-4111-8111-111111111111');
select lives_ok(
  $$select public.set_member_grade((select bm from tmp_c),
    'b2222222-2222-4222-8222-222222222222', 'B', null)$$,
  '다시 급수 지정'
);
select ok(
  (select public.is_club_sport_locked((select bm from tmp_c))),
  'member_grades가 있으면 종목 잠금'
);

-- grants
select ok(
  has_table_privilege('authenticated', 'public.member_grades', 'SELECT'),
  'authenticated SELECT on member_grades'
);
select ok(
  not has_table_privilege('authenticated', 'public.member_grades', 'INSERT'),
  'authenticated INSERT 없음'
);
select ok(
  not has_table_privilege('anon', 'public.member_grades', 'SELECT'),
  'anon SELECT 없음'
);
select ok(
  has_function_privilege(
    'authenticated',
    'public.set_member_grade(uuid,uuid,text,text)',
    'EXECUTE'
  ),
  'set_member_grade EXECUTE'
);

select * from finish();
rollback;

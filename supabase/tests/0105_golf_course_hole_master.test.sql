-- CLU-177: 홀 마스터 · 클럽 override · 스냅샷 · 격리
begin;
create extension if not exists pgtap with schema extensions;
select plan(47);

select has_table('public', 'club_course_overrides', 'club_course_overrides 테이블');
select has_table('public', 'golf_course_hole_history', 'golf_course_hole_history 테이블');
select has_column('public', 'golf_venue_courses', 'hole_handicaps', 'hole_handicaps 열');
select has_column('public', 'golf_venue_courses', 'hole_source', 'hole_source 열');
select has_column('public', 'golf_venue_courses', 'hole_confidence', 'hole_confidence 열');
select has_column('public', 'golf_rounds', 'hole_pars', '라운드 hole_pars 스냅샷 열');
select ok(public.golf_hole_pars_ok(9, 37, array[4,4,3,5,4,4,3,4,6]), '파6 포함 9홀 합37 OK');
select ok(not public.golf_hole_pars_ok(9, 38, array[4,4,3,5,4,4,3,4,7]), '파7 거부');
select ok(public.golf_hole_pars_ok(9, 36, null), 'hole_pars null 허용');
select ok(public.golf_hole_handicaps_ok(9, array[17,1,5,7,3,9,13,15,11]), 'hole_handicaps 길이·범위 OK');
select ok(not public.golf_hole_handicaps_ok(9, array[17,1,5,7,3,9,13,15]), 'hole_handicaps 길이 불일치');
select ok(public.golf_course_valid('파6코스', 9, 45), '9홀 파 상한 45');
select ok(not public.golf_course_valid('파6코스', 9, 46), '9홀 파 46 거부');
select ok(public.golf_course_verified_ok(true, 'cross_checked'), 'verified+cross_checked OK');
select ok(public.golf_course_verified_ok(true, 'official'), 'verified+official OK');
select ok(not public.golf_course_verified_ok(true, 'single_source'), 'verified+single_source 거부');
select ok(public.golf_course_verified_ok(false, 'single_source'), '미확인+single_source OK');
select ok(
  has_function_privilege('authenticated', 'public.get_course_holes(uuid,uuid)', 'EXECUTE'),
  'authenticated get_course_holes'
);
select ok(
  has_function_privilege('authenticated', 'public.upsert_club_course_override(uuid,uuid,int[],int[],int)', 'EXECUTE'),
  'authenticated upsert_club_course_override'
);
select ok(
  has_function_privilege('authenticated', 'public.confirm_course_holes(uuid,uuid,int[],int[],int)', 'EXECUTE'),
  'authenticated confirm_course_holes'
);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('e1050000-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','hm-a@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('e1050000-0000-4000-8000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','hm-m@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('e1050000-0000-4000-8000-000000000003','00000000-0000-0000-0000-000000000000','authenticated','authenticated','hm-b@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('e1050000-0000-4000-8000-000000000004','00000000-0000-0000-0000-000000000000','authenticated','authenticated','hm-x@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());

insert into public.profiles(id, nickname) values
 ('e1050000-0000-4000-8000-000000000001','adminA'),
 ('e1050000-0000-4000-8000-000000000002','memberA'),
 ('e1050000-0000-4000-8000-000000000003','adminB'),
 ('e1050000-0000-4000-8000-000000000004','outsider');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

-- 클럽 A·B
select test_as_user('e1050000-0000-4000-8000-000000000001');
select public.create_club('홀마스터A','golf',null,'KR','event_first',null);
select test_as_user('e1050000-0000-4000-8000-000000000003');
select public.create_club('홀마스터B','golf',null,'KR','event_first',null);
reset role;

create temporary table tmp_c as
select
  (select id from clubs where name='홀마스터A') as club_a,
  (select id from clubs where name='홀마스터B') as club_b;
grant select on tmp_c to authenticated;

set local role postgres;
insert into club_members(club_id,user_id,role,status) values
 ((select club_a from tmp_c),'e1050000-0000-4000-8000-000000000002','member','active');
update club_settings set auto_confirm_hours = 48 where club_id in (select club_a from tmp_c);

insert into golf_venues (id, source, source_key, kind, name, sido, sigungu, holes_total, ownership, verified) values
 ('a1050000-0000-4000-8000-000000000001','mcst','36:홀마스터테스트','field','홀마스터CC','세종',null,27,'대중제',true);
insert into golf_venue_courses (
  id, venue_id, name, holes, par, hole_pars, hole_handicaps, sort,
  verified, hole_source, hole_confidence
) values
 ('b1050000-0000-4000-8000-000000000001','a1050000-0000-4000-8000-000000000001','세종',9,36,
  array[4,5,3,4,5,4,4,3,4], array[17,1,5,7,3,9,13,15,11], 0, true,
  'golfpass:2026-12-15', 'cross_checked'),
 ('b1050000-0000-4000-8000-000000000002','a1050000-0000-4000-8000-000000000001','레이',9,36,
  array[4,4,5,4,3,5,4,3,4], array[18,2,10,4,12,14,8,6,16], 1, true,
  'golfpass:2026-12-15', 'cross_checked'),
 ('b1050000-0000-4000-8000-000000000003','a1050000-0000-4000-8000-000000000001','싱글',9,36,
  array[4,4,4,3,5,5,4,3,4], null, 2, false,
  'golfpass:2026-12-15', 'single_source'),
 ('b1050000-0000-4000-8000-000000000004','a1050000-0000-4000-8000-000000000001','빈코스',9,36,
  null, null, 3, false, null, null);

-- verified=true + single_source 제약
select throws_ok(
  $$insert into golf_venue_courses (
     venue_id, name, holes, par, hole_pars, verified, hole_confidence
   ) values (
     'a1050000-0000-4000-8000-000000000001', '나쁜확인', 9, 36,
     array[4,4,4,4,4,4,4,4,4], true, 'single_source'
   )$$,
  '23514', null, 'verified+single_source CHECK 거부'
);

-- 일반 회원: override upsert 거부
select test_as_user('e1050000-0000-4000-8000-000000000002');
select throws_ok(
  $$select public.upsert_club_course_override(
    (select club_a from tmp_c),
    'b1050000-0000-4000-8000-000000000001',
    array[4,4,4,4,4,4,4,4,4],
    null
  )$$,
  'P0001', 'FORBIDDEN', '일반 회원은 override 불가'
);

-- 마스터 직접 update 거부 (authenticated)
select throws_ok(
  $$update golf_venue_courses set hole_pars = array[5,5,5,5,5,5,5,5,5]
    where id = 'b1050000-0000-4000-8000-000000000001'$$,
  '42501', null, '회원은 마스터 직접 update 불가'
);

-- 운영진 A: 합계 검증 실패
select test_as_user('e1050000-0000-4000-8000-000000000001');
select throws_ok(
  $$select public.upsert_club_course_override(
    (select club_a from tmp_c),
    'b1050000-0000-4000-8000-000000000001',
    array[4,4,4,4,4,4,4,4,5],
    null
  )$$,
  'P0001', 'VALIDATION_FAILED', 'hole_pars 합≠par 거부'
);

-- 파7 거부 (합=코스 par 36이어도 원소 7은 거부)
select throws_ok(
  $$select public.upsert_club_course_override(
    (select club_a from tmp_c),
    'b1050000-0000-4000-8000-000000000001',
    array[3,3,3,3,3,4,5,5,7],
    null
  )$$,
  'P0001', 'VALIDATION_FAILED', 'override 파7 거부'
);

-- 파6 포함(합=par 코스를 레이로: par 36이 아니라 임시로 마스터 par와 맞는 배열 필요)
-- 세종 코스 par=36 → 파6 넣으면 합을 36으로: 4,4,3,5,4,4,3,3,6 = 36
select lives_ok(
  $$select public.upsert_club_course_override(
    (select club_a from tmp_c),
    'b1050000-0000-4000-8000-000000000001',
    array[4,4,3,5,4,4,3,3,6],
    null
  )$$,
  'override 파6 포함 저장 성공'
);

-- 운영진 A: override 성공 (이후 시나리오용으로 다시 덮어씀)
select lives_ok(
  $$select public.upsert_club_course_override(
    (select club_a from tmp_c),
    'b1050000-0000-4000-8000-000000000001',
    array[5,4,3,4,5,4,4,3,4],
    array[1,2,3,4,5,6,7,8,9]
  )$$,
  '운영진 A override 허용'
);

select is(
  (select source from public.get_course_holes(
    'b1050000-0000-4000-8000-000000000001',
    (select club_a from tmp_c)
  )),
  'club_override',
  '클럽 A 조회는 override 출처'
);

select is(
  (select hole_pars from public.get_course_holes(
    'b1050000-0000-4000-8000-000000000001',
    (select club_a from tmp_c)
  )),
  array[5,4,3,4,5,4,4,3,4]::int[],
  '클럽 A는 override 파'
);

-- 클럽 B 운영진: 같은 코스는 마스터
select test_as_user('e1050000-0000-4000-8000-000000000003');
select is(
  (select source from public.get_course_holes(
    'b1050000-0000-4000-8000-000000000001',
    (select club_b from tmp_c)
  )),
  'master_verified',
  '클럽 B는 마스터 확인됨'
);

select is(
  (select hole_pars from public.get_course_holes(
    'b1050000-0000-4000-8000-000000000001',
    (select club_b from tmp_c)
  )),
  array[4,5,3,4,5,4,4,3,4]::int[],
  '클럽 B는 마스터 파(격리)'
);

-- 클럽 B 운영진이 A 클럽 id로 upsert → FORBIDDEN
select throws_ok(
  $$select public.upsert_club_course_override(
    (select club_a from tmp_c),
    'b1050000-0000-4000-8000-000000000001',
    array[4,4,4,4,4,4,4,4,4],
    null
  )$$,
  'P0001', 'FORBIDDEN', '다른 클럽 운영진은 A override 불가'
);

-- 외부인: 클럽 A override select 불가
select test_as_user('e1050000-0000-4000-8000-000000000004');
select is(
  (select count(*)::int from club_course_overrides where club_id = (select club_a from tmp_c)),
  0,
  '비회원은 다른 클럽 override 안 보임'
);

-- hole_pars 제안이 생겼는지
reset role;
select ok(
  exists (
    select 1 from golf_course_suggestions
    where kind = 'hole_pars' and status = 'pending'
      and (payload ->> 'course_id') = 'b1050000-0000-4000-8000-000000000001'
      and payload -> 'hole_pars' = '[5,4,3,4,5,4,4,3,4]'::jsonb
  ),
  'override 시 hole_pars 제안 자동 생성'
);

-- 스냅샷: 라운드 저장 후 마스터·override 바꿔도 라운드 hole_pars 불변
select test_as_user('e1050000-0000-4000-8000-000000000002');
select lives_ok(
  $$select public.submit_golf_round(jsonb_build_object(
    'club_id', (select club_a from tmp_c),
    'round_kind', 'field',
    'course_name', '홀마스터 · 세종',
    'holes', 9,
    'par', 36,
    'venue_id', 'a1050000-0000-4000-8000-000000000001',
    'front_course_id', 'b1050000-0000-4000-8000-000000000001',
    'scores', jsonb_build_array(jsonb_build_object(
      'user_id', 'e1050000-0000-4000-8000-000000000002',
      'gross', 40,
      'hole_scores', jsonb_build_array(5,5,4,4,5,4,4,4,5)
    )),
    'idempotency_key', 'e1050000-0000-4000-8000-0000000000a1'
  ))$$,
  'override 반영 라운드 제출'
);

create temporary table tmp_m as
  select id from matches
  where club_id = (select club_a from tmp_c)
  order by created_at desc limit 1;
grant select on tmp_m to authenticated;

select is(
  (select hole_pars from golf_rounds where match_id = (select id from tmp_m)),
  array[5,4,3,4,5,4,4,3,4]::int[],
  '라운드에 override 파 스냅샷'
);

-- override 변경
select test_as_user('e1050000-0000-4000-8000-000000000001');
select public.upsert_club_course_override(
  (select club_a from tmp_c),
  'b1050000-0000-4000-8000-000000000001',
  array[4,4,4,4,4,4,4,4,4],
  null
);

-- 마스터도 service_role로 변경
reset role;
update golf_venue_courses
set hole_pars = array[4,4,4,4,4,4,4,3,5]
where id = 'b1050000-0000-4000-8000-000000000001';

select is(
  (select hole_pars from golf_rounds where match_id = (select id from tmp_m)),
  array[5,4,3,4,5,4,4,3,4]::int[],
  '마스터·override 변경 후에도 스냅샷 불변'
);

-- 제안 승인 → 마스터 반영 + 동일 override 정리
create temporary table tmp_s as
  select id from golf_course_suggestions
  where kind = 'hole_pars' and status = 'pending'
    and (payload ->> 'course_id') = 'b1050000-0000-4000-8000-000000000001'
    and payload -> 'hole_pars' = '[4,4,4,4,4,4,4,4,4]'::jsonb
  order by created_at desc limit 1;
grant select on tmp_s to authenticated;

-- 클럽 A override를 승인값과 같게 맞춤(이미 위 upsert로 동일)
select public.review_golf_suggestion((select id from tmp_s), true);

select is(
  (select hole_pars from golf_venue_courses where id = 'b1050000-0000-4000-8000-000000000001'),
  array[4,4,4,4,4,4,4,4,4]::int[],
  '승인 시 마스터 hole_pars 반영'
);

select is(
  (select count(*)::int from club_course_overrides
    where club_id = (select club_a from tmp_c)
      and course_id = 'b1050000-0000-4000-8000-000000000001'),
  0,
  '승인값과 같은 override 정리'
);

select ok(
  exists (
    select 1 from golf_course_hole_history
    where course_id = 'b1050000-0000-4000-8000-000000000001' and club_id is null
  ),
  '마스터 변경 이력 기록'
);

-- 이력: 일반 회원 select 불가
select test_as_user('e1050000-0000-4000-8000-000000000002');
select is(
  (select count(*)::int from golf_course_hole_history),
  0,
  '일반 회원은 이력 조회 불가'
);

-- single_source는 확인 전 표시
select test_as_user('e1050000-0000-4000-8000-000000000001');
select is(
  (select source from public.get_course_holes(
    'b1050000-0000-4000-8000-000000000003',
    (select club_a from tmp_c)
  )),
  'master_unverified',
  'single_source는 master_unverified(확인 전)'
);

select is(
  (select hole_confidence from public.get_course_holes(
    'b1050000-0000-4000-8000-000000000003',
    (select club_a from tmp_c)
  )),
  'single_source',
  '응답에 hole_confidence 포함'
);

-- hole_pars null 코스 조회·override 입력
select is(
  (select hole_pars from public.get_course_holes(
    'b1050000-0000-4000-8000-000000000004',
    (select club_a from tmp_c)
  )),
  null,
  'null hole_pars 코스 조회 허용'
);

select lives_ok(
  $$select public.upsert_club_course_override(
    (select club_a from tmp_c),
    'b1050000-0000-4000-8000-000000000004',
    array[4,4,4,4,4,4,4,4,4],
    null
  )$$,
  'null 마스터에도 override upsert 가능'
);

-- confirm: null 마스터는 값 없이 거부, 값 있으면 제안
select throws_ok(
  $$select public.confirm_course_holes(
    (select club_a from tmp_c),
    'b1050000-0000-4000-8000-000000000004',
    null, null
  )$$,
  'P0001', 'VALIDATION_FAILED', 'confirm은 hole_pars 없으면 거부'
);

select lives_ok(
  $$select public.confirm_course_holes(
    (select club_a from tmp_c),
    'b1050000-0000-4000-8000-000000000003',
    null, null
  )$$,
  'single_source 확인 → hole_pars 제안'
);

select * from finish();
rollback;

-- CLU-207: 경기 코스 지정 · get_course_holes가 클럽 override를 돌려준다
begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

select ok(
  has_function_privilege(
    'authenticated',
    'public.set_golf_round_courses(uuid,uuid,uuid,uuid)',
    'EXECUTE'
  ),
  'authenticated set_golf_round_courses'
);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('e1140000-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','a114@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('e1140000-0000-4000-8000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','m114@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('e1140000-0000-4000-8000-000000000003','00000000-0000-0000-0000-000000000000','authenticated','authenticated','b114@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('e1140000-0000-4000-8000-000000000004','00000000-0000-0000-0000-000000000000','authenticated','authenticated','x114@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());

insert into public.profiles(id, nickname) values
 ('e1140000-0000-4000-8000-000000000001','adminA'),
 ('e1140000-0000-4000-8000-000000000002','memberA'),
 ('e1140000-0000-4000-8000-000000000003','adminB'),
 ('e1140000-0000-4000-8000-000000000004','outsider');

create or replace function test_as_user_114(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user_114('e1140000-0000-4000-8000-000000000001');
select public.create_club('코스지정A','golf',null,'KR','event_first',null);
select test_as_user_114('e1140000-0000-4000-8000-000000000003');
select public.create_club('코스지정B','golf',null,'KR','event_first',null);
reset role;

create temporary table tmp_c114 as
select
  (select id from clubs where name='코스지정A') as club_a,
  (select id from clubs where name='코스지정B') as club_b;
grant select on tmp_c114 to authenticated;

set local role postgres;
insert into club_members(club_id,user_id,role,status) values
 ((select club_a from tmp_c114),'e1140000-0000-4000-8000-000000000002','member','active');

insert into golf_venues (id, source, source_key, kind, name, sido, sigungu, holes_total, ownership, verified) values
 ('a1140000-0000-4000-8000-000000000001','mcst','36:코스지정테스트','field','코스지정CC','세종',null,27,'대중제',true);
insert into golf_venue_courses (
  id, venue_id, name, holes, par, hole_pars, sort, verified, hole_source, hole_confidence
) values
 ('b1140000-0000-4000-8000-000000000001','a1140000-0000-4000-8000-000000000001','세종',9,36,
  null, 0, false, null, null),
 ('b1140000-0000-4000-8000-000000000002','a1140000-0000-4000-8000-000000000001','레이',9,36,
  array[4,4,5,4,3,5,4,3,4], 1, true, 'golfpass:2026-12-15', 'cross_checked');

select test_as_user_114('e1140000-0000-4000-8000-000000000001');
select lives_ok(
  $$select public.submit_golf_round(jsonb_build_object(
    'club_id', (select club_a from tmp_c114),
    'round_kind', 'field',
    'course_name', '이름만 있는 코스',
    'holes', 9,
    'par', 36,
    'scores', jsonb_build_array(jsonb_build_object(
      'user_id', 'e1140000-0000-4000-8000-000000000001',
      'gross', 42
    )),
    'idempotency_key', 'e1140000-0000-4000-8000-0000000000a1'
  ))$$,
  '코스 없이 필드 라운드 제출'
);

create temporary table tmp_m114 as
  select id from matches
  where club_id = (select club_a from tmp_c114)
  order by created_at desc limit 1;
grant select on tmp_m114 to authenticated;

select is(
  (select front_course_id from golf_rounds where match_id = (select id from tmp_m114)),
  null,
  '제출 직후 front_course_id 없음'
);

-- 일반 회원(입력자 아님)은 지정 불가
select test_as_user_114('e1140000-0000-4000-8000-000000000002');
select throws_ok(
  $$select public.set_golf_round_courses(
    (select id from tmp_m114),
    'a1140000-0000-4000-8000-000000000001',
    'b1140000-0000-4000-8000-000000000001',
    null
  )$$,
  'P0001', 'FORBIDDEN', '일반 회원은 코스 지정 불가'
);

-- 다른 클럽 운영진 불가
select test_as_user_114('e1140000-0000-4000-8000-000000000003');
select throws_ok(
  $$select public.set_golf_round_courses(
    (select id from tmp_m114),
    'a1140000-0000-4000-8000-000000000001',
    'b1140000-0000-4000-8000-000000000001',
    null
  )$$,
  'P0001', 'FORBIDDEN', '다른 클럽 운영진은 코스 지정 불가'
);

-- 18홀 코스를 9홀 라운드에 넣으면 거부
select test_as_user_114('e1140000-0000-4000-8000-000000000001');
select throws_ok(
  $$select public.set_golf_round_courses(
    (select id from tmp_m114),
    'a1140000-0000-4000-8000-000000000001',
    'b1140000-0000-4000-8000-000000000001',
    'b1140000-0000-4000-8000-000000000002'
  )$$,
  'P0001', 'VALIDATION_FAILED', '9홀 라운드에 후반 코스 거부'
);

select lives_ok(
  $$select public.set_golf_round_courses(
    (select id from tmp_m114),
    'a1140000-0000-4000-8000-000000000001',
    'b1140000-0000-4000-8000-000000000001',
    null
  )$$,
  '운영진이 전반 코스 지정'
);

select is(
  (select front_course_id from golf_rounds where match_id = (select id from tmp_m114)),
  'b1140000-0000-4000-8000-000000000001'::uuid,
  'front_course_id가 저장된다'
);

select is(
  (select venue_id from golf_rounds where match_id = (select id from tmp_m114)),
  'a1140000-0000-4000-8000-000000000001'::uuid,
  'venue_id가 저장된다'
);

select is(
  (select hole_pars from golf_rounds where match_id = (select id from tmp_m114)),
  null,
  '코스 지정은 hole_pars 스냅샷을 바꾸지 않는다'
);

select is(
  (select course_name from golf_rounds where match_id = (select id from tmp_m114)),
  '이름만 있는 코스',
  '코스 지정은 course_name 복사본을 바꾸지 않는다'
);

-- 클럽 override 저장 후 get_course_holes(p_club_id)가 club_override를 반환
select lives_ok(
  $$select public.upsert_club_course_override(
    (select club_a from tmp_c114),
    'b1140000-0000-4000-8000-000000000001',
    array[3,4,5,4,3,4,5,4,4],
    null,
    36
  )$$,
  '운영진 override 저장'
);

select is(
  (select source from public.get_course_holes(
    'b1140000-0000-4000-8000-000000000001',
    (select club_a from tmp_c114)
  )),
  'club_override',
  'get_course_holes(p_club_id) source=club_override'
);

select is(
  (select hole_pars from public.get_course_holes(
    'b1140000-0000-4000-8000-000000000001',
    (select club_a from tmp_c114)
  )),
  array[3,4,5,4,3,4,5,4,4]::int[],
  'get_course_holes(p_club_id)가 저장한 override 파를 반환'
);

select is(
  (select source from public.get_course_holes(
    'b1140000-0000-4000-8000-000000000001',
    null
  )),
  'master_unverified',
  'club_id 없이 조회하면 마스터 출처'
);

select * from finish();
rollback;

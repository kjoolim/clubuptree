-- T-049: 골프장·코스 기초데이터·검색 (FR-B28, TC-GV-01·02·05·07·08·09)
begin;
create extension if not exists pgtap with schema extensions;
select plan(28);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('a1111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','gvo@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('b2222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','gvm@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('c3333333-3333-4333-8333-333333333333','00000000-0000-0000-0000-000000000000','authenticated','authenticated','gvx@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());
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
select public.create_club('검색골프','golf','경기 의정부','KR','event_first',null);
reset role;

create temporary table tmp_c as select (select id from clubs where name='검색골프') as club;
grant select on tmp_c to authenticated;
insert into club_members(club_id,user_id,role,status)
select club, 'b2222222-2222-4222-8222-222222222222', 'member', 'active' from tmp_c;

insert into golf_venues (id, source, source_key, kind, name, sido, sigungu, holes_total, ownership, status, verified) values
 ('90000000-0000-4000-8000-000000000001','mcst','41630:솔빛레이크CC','field','솔빛레이크CC','경기','양주시',27,'대중제','open',true),
 ('90000000-0000-4000-8000-000000000002','mcst','41590:하늘레이크CC','field','하늘레이크CC','경기','화성시',18,'대중제','open',true),
 ('90000000-0000-4000-8000-000000000003','mcst','51130:누리레이크GC','field','누리레이크GC','강원','원주시',27,'회원제','open',true),
 ('90000000-0000-4000-8000-000000000004','mcst','41150:의정부레이크 컨트리클럽','field','의정부레이크 컨트리클럽','경기','의정부시',18,'대중제','open',true),
 ('90000000-0000-4000-8000-000000000005','mcst','41150:문닫은레이크CC','field','문닫은레이크CC','경기','의정부시',18,'대중제','closed',true),
 ('90000000-0000-4000-8000-000000000006','mcst','41150:산골CC','field','산골CC','경기','의정부시',18,'대중제','open',true),
 ('90000000-0000-4000-8000-000000000007','user',null,'screen','골프존 레이크점','경기','의정부시',null,null,'open',false);
insert into golf_venue_courses (id, venue_id, name, holes, par, sort, verified) values
 ('91000000-0000-4000-8000-000000000001','90000000-0000-4000-8000-000000000001','레이크',9,36,0,true),
 ('91000000-0000-4000-8000-000000000002','90000000-0000-4000-8000-000000000001','밸리',9,36,1,true),
 ('91000000-0000-4000-8000-000000000003','90000000-0000-4000-8000-000000000001','마운틴',9,36,2,true),
 ('91000000-0000-4000-8000-000000000004','90000000-0000-4000-8000-000000000002','전체 18홀',18,72,0,true);

-- TC-GV-02: 공백·접미어 무시
select is(public.golf_name_norm('솔빛 레이크 CC'), '솔빛레이크', '공백과 CC를 지운다');
select is(public.golf_name_norm('솔빛레이크컨트리클럽'), public.golf_name_norm('솔빛 레이크 CC'), '컨트리클럽과 CC는 같은 이름이 된다');
select is(public.golf_name_norm('라데나골프클럽(옛 이름)'), '라데나', '괄호 설명과 골프클럽을 지운다');

select test_as_user('b2222222-2222-4222-8222-222222222222');

-- TC-GV-01: '레이크' → 폐업 제외, 클럽 지역 가까운 순 (의정부 → 경기 → 강원)
select is(
  (select array_agg(name) from public.search_golf_venues('레이크', 'field', (select club from tmp_c), false, 20)),
  array['의정부레이크 컨트리클럽','솔빛레이크CC','하늘레이크CC','누리레이크GC'],
  '레이크 검색: 폐업 제외, 같은 시군구 → 같은 시도 → 나머지'
);
select ok(
  not exists (select 1 from public.search_golf_venues('레이크', null, null, false, 30) where name = '문닫은레이크CC'),
  '폐업한 골프장은 검색에 나오지 않는다'
);
select ok(
  not exists (select 1 from public.search_golf_venues('레이크', 'field', null, false, 30) where name = '산골CC'),
  '이름이 맞지 않는 골프장은 나오지 않는다'
);
select is(
  (select name from public.search_golf_venues('솔빛레이크컨트리클럽', 'field', null, false, 5) limit 1),
  '솔빛레이크CC',
  '''솔빛레이크컨트리클럽''으로 찾으면 솔빛레이크CC'
);
select is(
  (select name from public.search_golf_venues('솔빛 레이크 CC', 'field', null, false, 5) limit 1),
  '솔빛레이크CC',
  '''솔빛 레이크 CC''로 찾아도 솔빛레이크CC'
);
select is(
  (select array_agg(c->>'name' order by ord) from public.search_golf_venues('솔빛', 'field', null, false, 5) s,
     jsonb_array_elements(s.courses) with ordinality as x(c, ord)),
  array['레이크','밸리','마운틴'],
  '검색 결과에 active 코스가 순서대로 붙는다'
);
select is(
  (select jsonb_array_length(courses) from public.search_golf_venues('누리', 'field', null, false, 5) limit 1),
  0,
  '코스 정보가 없으면 빈 배열'
);
select is(
  (select array_agg(name) from public.search_golf_venues('레이크', 'screen', null, false, 20)),
  array['골프존 레이크점'],
  '스크린 필터는 스크린골프장만'
);
select is(
  (select count(*)::int from public.search_golf_venues('레이크', null, null, false, 2)),
  2,
  'limit만큼만 돌려준다'
);
select throws_ok(
  $$select * from public.search_golf_venues('레이크', null, null, true, 20)$$,
  'P0001', 'VALIDATION_FAILED',
  '''우리 클럽이 간 곳''은 클럽이 있어야 한다'
);

-- TC-GV-05: 직접 쓰기 거부
select throws_ok(
  $$insert into golf_venue_courses (venue_id, name, holes, par) values ('90000000-0000-4000-8000-000000000003', '몰래', 9, 36)$$,
  '42501', null,
  '회원이 golf_venue_courses에 직접 insert하면 거부된다'
);
select throws_ok(
  $$update golf_venue_courses set par = 30 where id = '91000000-0000-4000-8000-000000000001'$$,
  '42501', null,
  '회원이 golf_venue_courses를 직접 update하면 거부된다'
);
select throws_ok(
  $$update golf_venues set holes_total = 9 where id = '90000000-0000-4000-8000-000000000001'$$,
  '42501', null,
  '회원이 golf_venues를 직접 update하면 거부된다'
);
select throws_ok(
  $$insert into golf_course_suggestions (venue_id, kind, payload, created_by) values ('90000000-0000-4000-8000-000000000001', 'rename', '{}', auth.uid())$$,
  '42501', null,
  '회원이 수정 제안을 직접 insert하면 거부된다'
);
reset role;

select test_as_user('c3333333-3333-4333-8333-333333333333');
select throws_ok(
  $$select * from public.search_golf_venues('레이크', null, (select club from tmp_c), false, 20)$$,
  'P0001', 'FORBIDDEN',
  '다른 클럽 사람은 그 클럽 기준 검색을 못 한다'
);
select ok(
  (select count(*) from golf_venues) = 7,
  '로그인한 사람은 누구나 골프장 목록을 읽는다'
);
reset role;

-- 수정 제안은 본인 것만 보인다
insert into golf_course_suggestions (venue_id, kind, payload, created_by) values
 ('90000000-0000-4000-8000-000000000001', 'rename', '{"course_id":"91000000-0000-4000-8000-000000000001","name":"호수"}', 'b2222222-2222-4222-8222-222222222222'),
 ('90000000-0000-4000-8000-000000000001', 'par', '{"course_id":"91000000-0000-4000-8000-000000000001","par":35}', 'c3333333-3333-4333-8333-333333333333');
select test_as_user('b2222222-2222-4222-8222-222222222222');
select is((select count(*)::int from golf_course_suggestions), 1, '수정 제안은 본인 것만 보인다');
reset role;

-- TC-GV-09: 장소에 골프장 연결 → '우리 클럽이 간 곳'
select test_as_user('a1111111-1111-4111-8111-111111111111');
create temporary table tmp_place as
select public.upsert_place(jsonb_build_object(
  'club_id', club, 'name', '하늘레이크CC', 'golf_venue_id', '90000000-0000-4000-8000-000000000002',
  'course_labels', jsonb_build_array('레이크', '밸리'))) as id from tmp_c;
select ok(
  (select golf_venue_id = '90000000-0000-4000-8000-000000000002' and course_labels = array['레이크','밸리']
   from club_places where id = (select id from tmp_place)),
  '장소에 골프장과 코스 이름을 저장한다'
);
select is(
  (select array_agg(name) from public.search_golf_venues('', 'field', (select club from tmp_c), true, 20)),
  array['하늘레이크CC'],
  '''우리 클럽이 간 곳''은 장소에 연결한 골프장'
);
select is(
  (select name from public.search_golf_venues('레이크', 'field', (select club from tmp_c), false, 20) limit 1),
  '하늘레이크CC',
  '우리 클럽이 간 곳이 맨 앞'
);
select throws_ok(
  $$select public.upsert_place(jsonb_build_object('club_id', club, 'name', '없는 곳',
      'golf_venue_id', '90000000-0000-4000-8000-0000000000ff')) from tmp_c$$,
  'P0001', 'VALIDATION_FAILED',
  '없는 골프장은 연결할 수 없다'
);

-- TC-GV-07: 레이크/밸리 → course_name·holes·par 복사본 + 코스 연결
create temporary table tmp_round as
select public.submit_golf_round(jsonb_build_object(
  'club_id', club, 'round_kind', 'field',
  'course_name', '솔빛레이크CC · 레이크/밸리', 'holes', 18, 'par', 72,
  'venue_id', '90000000-0000-4000-8000-000000000001',
  'front_course_id', '91000000-0000-4000-8000-000000000001',
  'back_course_id', '91000000-0000-4000-8000-000000000002',
  'scores', jsonb_build_array(jsonb_build_object('user_id', 'a1111111-1111-4111-8111-111111111111', 'gross', 88))
)) as id from tmp_c;
select ok(
  (select course_name = '솔빛레이크CC · 레이크/밸리' and holes = 18 and par = 72
     and venue_id = '90000000-0000-4000-8000-000000000001'
     and front_course_id = '91000000-0000-4000-8000-000000000001'
     and back_course_id = '91000000-0000-4000-8000-000000000002'
   from golf_rounds where match_id = (select id from tmp_round)),
  '전반/후반 코스를 고른 라운드는 이름 복사본과 코스 연결을 함께 저장한다'
);
select throws_ok(
  $$select public.submit_golf_round(jsonb_build_object(
    'club_id', club, 'round_kind', 'field', 'course_name', '솔빛', 'holes', 18, 'par', 70,
    'venue_id', '90000000-0000-4000-8000-000000000001',
    'front_course_id', '91000000-0000-4000-8000-000000000001',
    'back_course_id', '91000000-0000-4000-8000-000000000002',
    'scores', jsonb_build_array(jsonb_build_object('user_id', 'a1111111-1111-4111-8111-111111111111', 'gross', 88))
  )) from tmp_c$$,
  'P0001', 'VALIDATION_FAILED',
  '홀·파가 고른 코스 합과 다르면 VALIDATION_FAILED'
);
select throws_ok(
  $$select public.submit_golf_round(jsonb_build_object(
    'club_id', club, 'round_kind', 'field', 'course_name', '섞임', 'holes', 18, 'par', 72,
    'venue_id', '90000000-0000-4000-8000-000000000003',
    'front_course_id', '91000000-0000-4000-8000-000000000004',
    'scores', jsonb_build_array(jsonb_build_object('user_id', 'a1111111-1111-4111-8111-111111111111', 'gross', 88))
  )) from tmp_c$$,
  'P0001', 'VALIDATION_FAILED',
  '다른 골프장의 코스는 고를 수 없다'
);
reset role;

-- TC-GV-08: 코스 이름이 나중에 바뀌어도 지난 라운드 이름은 그대로
update golf_venue_courses set name = '호수' where id = '91000000-0000-4000-8000-000000000001';
select is(
  (select course_name from golf_rounds where match_id = (select id from tmp_round)),
  '솔빛레이크CC · 레이크/밸리',
  '기초데이터 코스 이름이 바뀌어도 지난 라운드의 course_name은 그대로'
);

select * from finish();
rollback;

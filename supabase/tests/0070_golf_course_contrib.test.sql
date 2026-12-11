-- T-049a: 코스 등록·골프장 직접 추가·수정 제안·운영팀 승인 (FR-B29, TC-GV-03·04·05·06)
begin;
create extension if not exists pgtap with schema extensions;
select plan(36);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('a1111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','gco@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('b2222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','gcm@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('c3333333-3333-4333-8333-333333333333','00000000-0000-0000-0000-000000000000','authenticated','authenticated','gcx@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());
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

-- a: 족구 클럽 운영진(어느 클럽이든 운영진이면 등록 가능), b: 그 클럽 회원, c: 클럽 없음
select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.create_club('코스족구','jokgu','경기 의정부','KR','event_first',null);
reset role;
insert into club_members(club_id,user_id,role,status)
select id, 'b2222222-2222-4222-8222-222222222222', 'member', 'active' from clubs where name='코스족구';

insert into golf_venues (id, source, source_key, kind, name, sido, sigungu, holes_total, ownership, verified) values
 ('90000000-0000-4000-8000-000000000001','mcst','41630:솔빛레이크CC','field','솔빛레이크CC','경기','양주시',27,'대중제',true),
 ('90000000-0000-4000-8000-000000000003','mcst','51130:누리레이크GC','field','누리레이크GC','강원','원주시',27,'회원제',true),
 ('90000000-0000-4000-8000-000000000007','user',null,'screen','골프존 레이크점','경기','의정부시',null,null,false);
insert into golf_venue_courses (id, venue_id, name, holes, par, sort, verified) values
 ('91000000-0000-4000-8000-000000000001','90000000-0000-4000-8000-000000000001','레이크',9,36,0,true),
 ('91000000-0000-4000-8000-000000000002','90000000-0000-4000-8000-000000000001','밸리',9,36,1,true);

-- ── add_golf_courses ──
select test_as_user('b2222222-2222-4222-8222-222222222222');
select throws_ok(
  $$select public.add_golf_courses('90000000-0000-4000-8000-000000000003', '[{"name":"레이크","holes":9,"par":36}]')$$,
  'P0001', 'FORBIDDEN', '회원은 코스를 등록하지 못한다'
);
select test_as_user('a1111111-1111-4111-8111-111111111111');
select is(
  cardinality(public.add_golf_courses('90000000-0000-4000-8000-000000000003',
    '[{"name":" 레이크 ","holes":9,"par":36},{"name":"힐","holes":9,"par":36},{"name":"포레스트","holes":9,"par":35}]')),
  3, 'TC-GV-03 코스 없는 골프장에 코스 3개 등록'
);
reset role;
select results_eq(
  $$select name, holes, par, sort, verified, created_by from golf_venue_courses
    where venue_id = '90000000-0000-4000-8000-000000000003' order by sort$$,
  $$values ('레이크'::text, 9, 36, 0, false, 'a1111111-1111-4111-8111-111111111111'::uuid),
           ('힐'::text, 9, 36, 1, false, 'a1111111-1111-4111-8111-111111111111'::uuid),
           ('포레스트'::text, 9, 35, 2, false, 'a1111111-1111-4111-8111-111111111111'::uuid)$$,
  '이름은 앞뒤 공백을 지우고, 확인 전(verified=false)으로 바로 쓴다'
);
select test_as_user('a1111111-1111-4111-8111-111111111111');
select throws_ok(
  $$select public.add_golf_courses('90000000-0000-4000-8000-000000000001', '[{"name":"마운틴","holes":9,"par":36}]')$$,
  'P0001', 'VALIDATION_FAILED', 'TC-GV-04 코스가 있는 골프장에는 등록하지 못한다(수정 제안으로)'
);
select throws_ok(
  $$select public.add_golf_courses('90000000-0000-4000-8000-000000000007', '[{"name":"A","holes":9,"par":36}]')$$,
  'P0001', 'VALIDATION_FAILED', '스크린 매장에는 코스를 등록하지 않는다'
);
reset role;
delete from golf_venue_courses where venue_id = '90000000-0000-4000-8000-000000000003';
select test_as_user('a1111111-1111-4111-8111-111111111111');
select throws_ok(
  $$select public.add_golf_courses('90000000-0000-4000-8000-000000000003', '[{"name":"레이크","holes":9,"par":50}]')$$,
  'P0001', 'VALIDATION_FAILED', '9홀 파는 27–40'
);
select throws_ok(
  $$select public.add_golf_courses('90000000-0000-4000-8000-000000000003', '[{"name":"레이크","holes":9,"par":36},{"name":"레이크","holes":9,"par":36}]')$$,
  'P0001', 'VALIDATION_FAILED', '같은 이름 코스를 두 번 넣지 못한다'
);
select throws_ok(
  $$select public.add_golf_courses('90000000-0000-4000-8000-000000000003', '[]')$$,
  'P0001', 'VALIDATION_FAILED', '코스는 1개 이상'
);
select throws_ok(
  $$select public.add_golf_courses('90000000-0000-4000-8000-0000000000ff', '[{"name":"A","holes":9,"par":36}]')$$,
  'P0001', 'NOT_FOUND', '없는 골프장'
);

-- ── TC-GV-05 직접 쓰기 거부 ──
select throws_ok(
  $$insert into golf_venue_courses (venue_id, name, holes, par) values ('90000000-0000-4000-8000-000000000003', 'X', 9, 36)$$,
  '42501', null, 'TC-GV-05 코스 직접 insert 거부'
);
select throws_ok(
  $$update golf_venue_courses set par = 30 where id = '91000000-0000-4000-8000-000000000001'$$,
  '42501', null, 'TC-GV-05 코스 직접 update 거부'
);
select throws_ok(
  $$insert into golf_course_suggestions (venue_id, kind, payload, created_by) values ('90000000-0000-4000-8000-000000000001', 'archive', '{}', 'a1111111-1111-4111-8111-111111111111')$$,
  '42501', null, '제안 직접 insert 거부'
);

-- ── add_golf_venue ──
select ok(
  public.add_golf_venue('{"name":"새솔CC","kind":"field","sido":"경기","sigungu":"포천시","holes_total":18}') is not null,
  '운영진은 목록에 없는 골프장을 추가한다'
);
reset role;
select results_eq(
  $$select source, kind, sido, sigungu, holes_total, verified, created_by from golf_venues where name = '새솔CC'$$,
  $$values ('user'::text, 'field'::text, '경기'::text, '포천시'::text, 18, false, 'a1111111-1111-4111-8111-111111111111'::uuid)$$,
  '직접 추가는 source=user, 확인 전'
);
select test_as_user('a1111111-1111-4111-8111-111111111111');
select throws_ok(
  $$select public.add_golf_venue('{"name":"솔빛 레이크 컨트리클럽","kind":"field","sido":"경기","sigungu":"양주","holes_total":27}')$$,
  'P0001', 'DUPLICATE', '정리한 이름·시군구가 같으면 DUPLICATE (끝의 시 무시)'
);
select ok(
  public.add_golf_venue('{"name":"솔빛레이크CC","kind":"field","sido":"충북","sigungu":"충주시","holes_total":18}') is not null,
  '시군구가 다르면 같은 이름도 추가된다'
);
select throws_ok(
  $$select public.add_golf_venue('{"name":"홀없는CC","kind":"field","sido":"경기"}')$$,
  'P0001', 'VALIDATION_FAILED', '필드는 홀 수가 필요하다'
);
select throws_ok(
  $$select public.add_golf_venue('{"name":"지역없는CC","kind":"field","holes_total":18}')$$,
  'P0001', 'VALIDATION_FAILED', '시도가 필요하다'
);
select test_as_user('b2222222-2222-4222-8222-222222222222');
select throws_ok(
  $$select public.add_golf_venue('{"name":"회원추가","kind":"screen","sido":"경기"}')$$,
  'P0001', 'FORBIDDEN', '회원은 골프장을 직접 추가하지 못한다'
);

-- ── suggest_golf_course_change ──
select ok(
  public.suggest_golf_course_change('90000000-0000-4000-8000-000000000001', 'rename',
    '{"course_id":"91000000-0000-4000-8000-000000000001","name":"호수","note":"올해 바뀜"}') is not null,
  '회원은 코스 이름 수정 제안을 보낸다'
);
select results_eq(
  $$select kind, payload, status from golf_course_suggestions where created_by = 'b2222222-2222-4222-8222-222222222222'$$,
  $$values ('rename'::text, '{"course_id":"91000000-0000-4000-8000-000000000001","from":"레이크","name":"호수","note":"올해 바뀜"}'::jsonb, 'pending'::text)$$,
  '제안에는 바꾸기 전 값을 같이 남긴다'
);
select throws_ok(
  $$select public.suggest_golf_course_change('90000000-0000-4000-8000-000000000001', 'par', '{"course_id":"91000000-0000-4000-8000-000000000001","par":36}')$$,
  'P0001', 'VALIDATION_FAILED', '같은 파로 바꾸는 제안은 거부'
);
select throws_ok(
  $$select public.suggest_golf_course_change('90000000-0000-4000-8000-000000000001', 'archive', '{"course_id":"91000000-0000-4000-8000-0000000000ff"}')$$,
  'P0001', 'VALIDATION_FAILED', '그 골프장의 코스가 아니면 거부'
);
select throws_ok(
  $$select public.suggest_golf_course_change('90000000-0000-4000-8000-000000000001', 'add_course', '{"name":"밸리","holes":9,"par":36}')$$,
  'P0001', 'VALIDATION_FAILED', '이미 있는 코스 이름 추가 제안은 거부'
);
select throws_ok(
  $$select public.suggest_golf_course_change('90000000-0000-4000-8000-000000000001', 'delete', '{}')$$,
  'P0001', 'VALIDATION_FAILED', '모르는 제안 종류'
);
select test_as_user('c3333333-3333-4333-8333-333333333333');
select throws_ok(
  $$select public.suggest_golf_course_change('90000000-0000-4000-8000-000000000001', 'close_venue', '{}')$$,
  'P0001', 'FORBIDDEN', '클럽 회원이 아니면 제안하지 못한다'
);

-- ── TC-GV-06 하루 10건 (어제 기록은 세지 않는다) ──
reset role;
insert into audit_logs (club_id, actor_id, action, target, created_at)
select null, 'b2222222-2222-4222-8222-222222222222', 'golf.suggestion.add', 'golf_venue:x', now() - interval '2 days'
from generate_series(1, 20);
select test_as_user('b2222222-2222-4222-8222-222222222222');
select lives_ok(
  $$select public.suggest_golf_course_change('90000000-0000-4000-8000-000000000001', 'add_course', format('{"name":"코스%s","holes":9,"par":36}', n)::jsonb)
    from generate_series(2, 10) n$$,
  '오늘 2–10번째 제안은 된다'
);
select throws_ok(
  $$select public.suggest_golf_course_change('90000000-0000-4000-8000-000000000001', 'close_venue', '{}')$$,
  'P0001', 'RATE_LIMITED', 'TC-GV-06 하루 11번째 제안은 RATE_LIMITED'
);
select test_as_user('a1111111-1111-4111-8111-111111111111');
select lives_ok(
  $$select public.suggest_golf_course_change('90000000-0000-4000-8000-000000000001', 'close_venue', '{}')$$,
  '다른 사람은 따로 센다'
);

-- ── review_golf_suggestion (service role만) ──
select throws_ok(
  $$select public.review_golf_suggestion((select id from golf_course_suggestions limit 1), true)$$,
  '42501', null, '회원은 승인 함수를 부르지 못한다'
);
reset role;
create temporary table tmp_s as
select id, kind, payload, created_by from golf_course_suggestions;
grant select on tmp_s to service_role;
update golf_venues set verified = false where id = '90000000-0000-4000-8000-000000000001';
set local role service_role;
select public.review_golf_suggestion((select id from tmp_s where kind = 'rename'), true);
select public.review_golf_suggestion((select id from tmp_s where payload ->> 'name' = '코스2'), true);
select public.review_golf_suggestion((select id from tmp_s where payload ->> 'name' = '코스3'), false);
reset role;
select results_eq(
  $$select name, verified, status from golf_venue_courses where venue_id = '90000000-0000-4000-8000-000000000001' order by sort$$,
  $$values ('호수'::text, true, 'active'::text), ('밸리'::text, true, 'active'::text), ('코스2'::text, true, 'active'::text)$$,
  '승인하면 이름 변경·코스 추가가 반영되고 확인됨, 거절한 제안은 반영 안 됨'
);
select ok(
  (select verified from golf_venues where id = '90000000-0000-4000-8000-000000000001'),
  '승인하면 골프장도 확인됨'
);
select results_eq(
  $$select status from golf_course_suggestions where id in (select id from tmp_s where kind = 'rename' or payload ->> 'name' in ('코스2','코스3')) order by payload ->> 'name'$$,
  $$values ('approved'::text), ('rejected'::text), ('approved'::text)$$,
  '승인·거절 상태가 남는다'
);
set local role service_role;
select throws_ok(
  $$select public.review_golf_suggestion((select id from tmp_s where kind = 'rename'), false)$$,
  'P0001', 'INVALID_STATE', '이미 처리한 제안은 다시 못 바꾼다'
);
select public.review_golf_suggestion(
  (select id from tmp_s where kind = 'close_venue' and created_by = 'a1111111-1111-4111-8111-111111111111'), true);
reset role;
select is(
  (select status from golf_venues where id = '90000000-0000-4000-8000-000000000001'),
  'closed', '폐업 제안을 승인하면 검색에서 빠지는 closed'
);
select test_as_user('b2222222-2222-4222-8222-222222222222');
select is(
  (select count(*)::int from golf_course_suggestions),
  10, '제안은 본인 것만 보인다'
);

select * from finish();
rollback;

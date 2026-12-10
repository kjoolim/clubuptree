-- T-020a: 일정 편집 — 유형·종료·응답 마감·지도·진행자·골프 라운드 정보 (FR-A04, FR-B27)
begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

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
select public.create_club('편집골프','golf',null,'KR','event_first',null);
select public.create_club('편집족구','jokgu',null,'KR','event_first',null);
reset role;

create temporary table tmp_c as
select
  (select id from clubs where name='편집골프') as golf,
  (select id from clubs where name='편집족구') as jokgu,
  date_trunc('hour', now()) + interval '3 days' as s;
grant select on tmp_c to authenticated;

insert into club_members(club_id,user_id,role,status)
select golf, 'b2222222-2222-4222-8222-222222222222', 'member', 'active' from tmp_c;

select test_as_user('a1111111-1111-4111-8111-111111111111');

create temporary table tmp_ev (id uuid);
grant all on tmp_ev to authenticated;

insert into tmp_ev
select public.upsert_event(jsonb_build_object(
  'club_id', golf, 'kind', 'tournament', 'title', '12월 월례회',
  'starts_at', s, 'ends_at', s + interval '5 hours',
  'rsvp_deadline', s - interval '1 day',
  'place_name', '자이 CC', 'place_url', 'https://map.naver.com/p/xyz',
  'capacity', 24,
  'round_kind', 'field', 'course_name', '자이 CC 동·서', 'tee_time', s + interval '40 minutes',
  'facilitator_ids', jsonb_build_array('b2222222-2222-4222-8222-222222222222')
)) from tmp_c;

select is(
  (select kind from events where id = (select id from tmp_ev)),
  'tournament',
  '월례회 유형으로 생성된다'
);
select ok(
  (select e.ends_at = c.s + interval '5 hours' and e.rsvp_deadline = c.s - interval '1 day'
     and e.place_url = 'https://map.naver.com/p/xyz'
   from events e, tmp_c c where e.id = (select id from tmp_ev)),
  '종료·응답 마감·지도 링크가 저장된다'
);
select ok(
  (select e.round_kind = 'field' and e.course_name = '자이 CC 동·서'
     and e.tee_time = c.s + interval '40 minutes'
   from events e, tmp_c c where e.id = (select id from tmp_ev)),
  '골프 라운드 정보(필드·코스·티타임)가 저장된다'
);
select results_eq(
  $$select user_id from event_facilitators where event_id = (select id from tmp_ev)$$,
  $$values ('b2222222-2222-4222-8222-222222222222'::uuid)$$,
  '진행자가 저장된다'
);

-- 수정: facilitator_ids 없으면 진행자 유지, 빈 배열이면 비움
select lives_ok(
  $$select public.upsert_event(jsonb_build_object(
      'id', (select id from tmp_ev), 'club_id', golf, 'kind', 'regular',
      'title', '12월 정기 라운드', 'starts_at', s, 'round_kind', 'screen'
    )) from tmp_c$$,
  '운영진은 일정을 수정한다'
);
select ok(
  (select kind = 'regular' and title = '12월 정기 라운드' and round_kind = 'screen'
     and course_name is null and ends_at is null
   from events where id = (select id from tmp_ev)),
  '수정 내용이 반영된다'
);
select is(
  (select count(*)::int from event_facilitators where event_id = (select id from tmp_ev)),
  1,
  'facilitator_ids가 없으면 진행자는 그대로다'
);
select public.upsert_event(jsonb_build_object(
  'id', (select id from tmp_ev), 'club_id', golf, 'title', '12월 정기 라운드',
  'starts_at', s, 'facilitator_ids', '[]'::jsonb
)) from tmp_c;
select is(
  (select count(*)::int from event_facilitators where event_id = (select id from tmp_ev)),
  0,
  '빈 목록이면 진행자를 비운다'
);

-- 검증
select throws_ok(
  $$select public.upsert_event(jsonb_build_object(
      'club_id', golf, 'title', 't', 'starts_at', s, 'ends_at', s - interval '1 hour'
    )) from tmp_c$$,
  'P0001', 'VALIDATION_FAILED', '종료가 시작보다 이르면 거부'
);
select throws_ok(
  $$select public.upsert_event(jsonb_build_object(
      'club_id', golf, 'title', 't', 'starts_at', s, 'rsvp_deadline', s + interval '1 hour'
    )) from tmp_c$$,
  'P0001', 'VALIDATION_FAILED', '응답 마감이 시작보다 늦으면 거부'
);
select throws_ok(
  $$select public.upsert_event(jsonb_build_object(
      'club_id', golf, 'title', 't', 'starts_at', s, 'place_url', 'javascript:alert(1)'
    )) from tmp_c$$,
  'P0001', 'VALIDATION_FAILED', 'http(s)가 아닌 지도 링크 거부'
);
select throws_ok(
  $$select public.upsert_event(jsonb_build_object(
      'club_id', golf, 'title', 't', 'starts_at', s,
      'facilitator_ids', jsonb_build_array('c3333333-3333-4333-8333-333333333333')
    )) from tmp_c$$,
  'P0001', 'VALIDATION_FAILED', '클럽 회원이 아닌 진행자 거부'
);

-- 족구 클럽은 골프 라운드 정보를 저장하지 않는다
select is(
  (select round_kind from events where id = public.upsert_event(jsonb_build_object(
     'club_id', (select jokgu from tmp_c), 'title', '족구 정모', 'starts_at', (select s from tmp_c),
     'round_kind', 'field', 'course_name', 'x'
  ))),
  null,
  '족구 클럽 일정에는 골프 정보가 저장되지 않는다'
);

-- 반복 생성: 모든 인스턴스에 진행자·티타임 간격 복사
select public.upsert_event(jsonb_build_object(
  'club_id', golf, 'title', '주간 스크린', 'starts_at', s,
  'recurrence', 'FREQ=WEEKLY;BYDAY=' || (array['SU','MO','TU','WE','TH','FR','SA'])[extract(dow from s at time zone 'Asia/Seoul')::int + 1],
  'tee_time', s + interval '10 minutes',
  'facilitator_ids', jsonb_build_array('b2222222-2222-4222-8222-222222222222')
)) from tmp_c;
select is(
  (select count(*)::int from event_facilitators f join events e on e.id = f.event_id
   where e.title = '주간 스크린'),
  (select count(*)::int from events where title = '주간 스크린'),
  '반복 일정 모든 회차에 진행자가 들어간다'
);
select ok(
  (select bool_and(tee_time = starts_at + interval '10 minutes') from events where title = '주간 스크린'),
  '반복 일정 회차마다 티타임 간격이 같다'
);

-- 권한
select test_as_user('b2222222-2222-4222-8222-222222222222');
select throws_ok(
  $$select public.upsert_event(jsonb_build_object(
      'id', (select id from tmp_ev), 'club_id', golf, 'title', '거부', 'starts_at', s
    )) from tmp_c$$,
  'P0001', 'FORBIDDEN', '일반 회원은 수정 거부'
);
select test_as_user('c3333333-3333-4333-8333-333333333333');
select is(
  (select count(*)::int from event_facilitators),
  0,
  '다른 클럽 사람은 진행자 목록을 볼 수 없다'
);

select * from finish();
rollback;

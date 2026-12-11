-- T-020b: 자주 쓰는 장소·기본 장소 (FR-A30, TC-DB-PL-01~04)
begin;
create extension if not exists pgtap with schema extensions;
select plan(26);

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
select public.create_club('장소골프','golf',null,'KR','event_first',null);
reset role;

create temporary table tmp_c as
select (select id from clubs where name='장소골프') as club,
       date_trunc('hour', now()) + interval '3 days' as s;
grant select on tmp_c to authenticated;
insert into club_members(club_id,user_id,role,status)
select club, 'b2222222-2222-4222-8222-222222222222', 'member', 'active' from tmp_c;

create temporary table tmp_p (k text primary key, id uuid);
grant all on tmp_p to authenticated;
create temporary table tmp_ev (k text primary key, id uuid);
grant all on tmp_ev to authenticated;

select test_as_user('a1111111-1111-4111-8111-111111111111');

insert into tmp_p select 'sol', public.upsert_place(jsonb_build_object(
  'club_id', club, 'name', '솔빛CC', 'map_url', 'https://map.naver.com/p/sol',
  'course_labels', jsonb_build_array('OUT', 'IN'))) from tmp_c;
insert into tmp_p select 'sky', public.upsert_place(jsonb_build_object(
  'club_id', club, 'name', '하늘숲CC')) from tmp_c;

select ok(
  (select is_default from club_places where id = (select id from tmp_p where k='sol'))
  and not (select is_default from club_places where id = (select id from tmp_p where k='sky')),
  '클럽의 첫 장소가 기본 장소가 된다'
);
select is(
  (select home_place_id from clubs where id = (select club from tmp_c)),
  (select id from tmp_p where k='sol'),
  '기본 장소가 클럽 활동 장소(home_place_id)가 된다'
);
select is(
  (select course_labels from club_places where id = (select id from tmp_p where k='sol')),
  array['OUT','IN'],
  '골프 코스 이름 2개를 저장한다'
);

-- 일정: 저장 장소를 고르면 이름·링크를 서버가 복사한다
insert into tmp_ev select 'a', public.upsert_event(jsonb_build_object(
  'club_id', club, 'title', '월례회 A', 'starts_at', s,
  'place_id', (select id from tmp_p where k='sol'), 'place_name', '아무 이름')) from tmp_c;
insert into tmp_ev select 'b', public.upsert_event(jsonb_build_object(
  'club_id', club, 'title', '월례회 B', 'starts_at', s + interval '7 days',
  'place_id', (select id from tmp_p where k='sol'))) from tmp_c;
insert into tmp_ev select 'c', public.upsert_event(jsonb_build_object(
  'club_id', club, 'title', '월례회 C', 'starts_at', s + interval '14 days',
  'place_id', (select id from tmp_p where k='sol'))) from tmp_c;
insert into tmp_ev select 'd', public.upsert_event(jsonb_build_object(
  'club_id', club, 'title', '직접 쓴 장소', 'starts_at', s,
  'place_name', '동네 연습장')) from tmp_c;

select ok(
  (select place_name = '솔빛CC' and place_url = 'https://map.naver.com/p/sol'
     and place_id = (select id from tmp_p where k='sol') and overridden = '{}'
   from events where id = (select id from tmp_ev where k='a')),
  '저장 장소를 고르면 이름·지도 링크를 장소에서 복사한다'
);
select ok(
  (select place_id is null and place_name = '동네 연습장' from events where id = (select id from tmp_ev where k='d')),
  '직접 쓴 장소는 place_id 없이 이름만 저장한다'
);

-- 이 일정만 다른 장소로 → overridden에 place
select lives_ok(
  $$select public.upsert_event(jsonb_build_object(
      'id', (select id from tmp_ev where k='b'), 'club_id', club, 'title', '월례회 B',
      'starts_at', s + interval '7 days', 'place_id', (select id from tmp_p where k='sky')))
    from tmp_c$$,
  '이 일정만 다른 저장 장소로 바꾼다'
);
select ok(
  (select place_name = '하늘숲CC' and overridden = '{place}' from events where id = (select id from tmp_ev where k='b')),
  '장소를 바꾼 일정은 overridden에 place가 남는다'
);
select lives_ok(
  $$select public.upsert_event(jsonb_build_object(
      'id', (select id from tmp_ev where k='c'), 'club_id', club, 'title', '월례회 C 이름만',
      'starts_at', s + interval '14 days', 'place_id', (select id from tmp_p where k='sol')))
    from tmp_c$$,
  '장소는 그대로 두고 제목만 고친다'
);
select is(
  (select overridden from events where id = (select id from tmp_ev where k='c')),
  '{}'::text[],
  '장소를 안 바꾸면 overridden이 비어 있다'
);

-- TC-DB-PL-03: 장소 정보 수정 + apply_to_future
reset role;
update events set starts_at = now() - interval '2 days', ends_at = null, rsvp_deadline = null
where id = (select id from tmp_ev where k='a');
-- 따로 '이 일정만' 장소를 고친 적이 있는 미래 일정
update events set overridden = '{place}' where id = (select id from tmp_ev where k='c');
select test_as_user('a1111111-1111-4111-8111-111111111111');

select lives_ok(
  $$select public.upsert_place(jsonb_build_object(
      'id', (select id from tmp_p where k='sol'), 'name', '솔빛컨트리클럽',
      'map_url', 'https://map.naver.com/p/sol2', 'course_labels', jsonb_build_array('OUT','IN')), true)$$,
  '장소 이름·링크를 고치고 앞으로의 일정에도 적용한다'
);
select is(
  (select place_name from events where id = (select id from tmp_ev where k='a')),
  '솔빛CC',
  '지난 일정의 장소는 그대로 남는다'
);
select is(
  (select place_name from events where id = (select id from tmp_ev where k='c')),
  '솔빛CC',
  '따로 장소를 고친 일정(overridden에 place)은 그대로 둔다'
);

insert into tmp_ev select 'f', public.upsert_event(jsonb_build_object(
  'club_id', club, 'title', '월례회 F', 'starts_at', s + interval '21 days',
  'place_id', (select id from tmp_p where k='sol'))) from tmp_c;
select lives_ok(
  $$select public.upsert_place(jsonb_build_object(
      'id', (select id from tmp_p where k='sol'), 'name', '솔빛CC',
      'map_url', 'https://map.naver.com/p/sol3'), true)$$,
  '다시 이름을 고친다'
);
select ok(
  (select place_name = '솔빛CC' and place_url = 'https://map.naver.com/p/sol3'
   from events where id = (select id from tmp_ev where k='f')),
  '그 장소를 쓰는 미래 일정의 복사본이 갱신된다'
);

-- TC-DB-PL-01: 기본 장소 바꾸기 → 이전 기본 해제, apply_to_future로 미래 일정도
select lives_ok(
  $$select public.set_default_place((select id from tmp_p where k='sky'), true)$$,
  '기본 장소를 바꾼다'
);
select results_eq(
  $$select name from club_places where club_id = (select club from tmp_c) and is_default$$,
  $$values ('하늘숲CC'::text)$$,
  '기본 장소는 클럽에 1개뿐이다'
);
select ok(
  (select home_place_id = (select id from tmp_p where k='sky') from clubs where id = (select club from tmp_c))
  and (select place_name = '하늘숲CC' from events where id = (select id from tmp_ev where k='f')),
  '활동 장소와 이전 기본 장소를 쓰던 미래 일정이 새 기본 장소로 바뀐다'
);

-- 보관
select lives_ok(
  $$select public.archive_place((select id from tmp_p where k='sky'))$$,
  '기본 장소를 보관한다'
);
select ok(
  (select archived_at is not null and not is_default from club_places where id = (select id from tmp_p where k='sky'))
  and (select home_place_id is null from clubs where id = (select club from tmp_c))
  and (select place_name = '하늘숲CC' from events where id = (select id from tmp_ev where k='f')),
  '보관하면 기본·활동 장소에서 빠지고 일정의 장소 이름은 남는다'
);
select throws_ok(
  $$select public.upsert_event(jsonb_build_object(
      'club_id', club, 'title', '보관 장소', 'starts_at', s,
      'place_id', (select id from tmp_p where k='sky'))) from tmp_c$$,
  'P0001', 'VALIDATION_FAILED',
  '보관한 장소로 새 일정을 만들 수 없다'
);

-- TC-DB-PL-02: 보관 안 한 장소 20개 제한
select lives_ok(
  $$select public.upsert_place(jsonb_build_object('club_id', club, 'name', '장소 ' || g))
    from tmp_c, generate_series(1, 19) g$$,
  '보관 안 한 장소를 20개까지 만든다'
);
select throws_ok(
  $$select public.upsert_place(jsonb_build_object('club_id', club, 'name', '21번째')) from tmp_c$$,
  'P0001', 'VALIDATION_FAILED',
  '21번째 장소는 VALIDATION_FAILED'
);

-- TC-DB-PL-04: 회원은 직접 쓰기 불가, RPC도 FORBIDDEN, 읽기는 가능
select test_as_user('b2222222-2222-4222-8222-222222222222');
select throws_ok(
  $$insert into club_places (club_id, name) select club, '몰래' from tmp_c$$,
  '42501', null,
  '회원이 club_places에 직접 insert하면 거부된다'
);
select throws_ok(
  $$select public.upsert_place(jsonb_build_object('club_id', club, 'name', '회원 장소')) from tmp_c$$,
  'P0001', 'FORBIDDEN',
  '회원은 장소를 만들 수 없다'
);
select ok(
  (select count(*) from club_places where club_id = (select club from tmp_c)) = 21,
  '회원은 클럽 장소 목록(보관 포함)을 읽는다'
);
select test_as_user('c3333333-3333-4333-8333-333333333333');
select is(
  (select count(*)::int from club_places),
  0,
  '다른 클럽 사람은 장소를 볼 수 없다'
);
reset role;

select * from finish();
rollback;

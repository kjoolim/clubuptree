-- T-043a: 골프 출발 기본값 (FR-B18) — 기본값, 운영진만 수정, 범위 검증
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('a1111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','o@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('b2222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','m@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());
insert into public.profiles(id,nickname) values
 ('a1111111-1111-4111-8111-111111111111','o'),
 ('b2222222-2222-4222-8222-222222222222','m');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.create_club('티간격골프','golf',null,'KR','event_first',null);
reset role;

create temporary table tmp_c as select (select id from clubs where name='티간격골프') as golf;
grant select on tmp_c to authenticated;
insert into club_members(club_id,user_id,role,status)
select golf, 'b2222222-2222-4222-8222-222222222222', 'member', 'active' from tmp_c;

select results_eq(
  $$select golf_tee_interval_min::int, golf_split_min_groups::int, golf_course_labels
    from club_settings where club_id = (select golf from tmp_c)$$,
  $$values (7, 5, '{OUT,IN}'::text[])$$,
  '기본값: 티 간격 7분, 5조 이상이면 두 코스, 코스 이름 OUT/IN'
);

select test_as_user('b2222222-2222-4222-8222-222222222222');
select throws_ok(
  $$select public.update_club_settings((select golf from tmp_c), '{"golf_tee_interval_min": 8}')$$,
  'P0001', 'FORBIDDEN', '일반 회원은 출발 기본값을 바꿀 수 없다'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
select lives_ok(
  $$select public.update_club_settings((select golf from tmp_c),
    '{"golf_tee_interval_min": 8, "golf_split_min_groups": 6, "golf_course_labels": [" 동 ", "서"]}')$$,
  '운영진은 출발 기본값을 바꿀 수 있다'
);
reset role;

select results_eq(
  $$select golf_tee_interval_min::int, golf_split_min_groups::int, golf_course_labels
    from club_settings where club_id = (select golf from tmp_c)$$,
  $$values (8, 6, '{동,서}'::text[])$$,
  '바꾼 값이 저장되고 코스 이름 앞뒤 공백은 지운다'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
select lives_ok(
  $$select public.update_club_settings((select golf from tmp_c), '{"join_mode": "approval"}')$$,
  '다른 설정만 바꾸면 출발 기본값은 그대로'
);
reset role;
select is(
  (select golf_tee_interval_min::int from club_settings where club_id = (select golf from tmp_c)),
  8, '다른 설정 변경 후에도 티 간격 유지'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
select throws_ok(
  $$select public.update_club_settings((select golf from tmp_c), '{"golf_tee_interval_min": 4}')$$,
  'P0001', 'VALIDATION_FAILED', '티 간격 5분 미만은 거부'
);
select throws_ok(
  $$select public.update_club_settings((select golf from tmp_c), '{"golf_tee_interval_min": 7.5}')$$,
  'P0001', 'VALIDATION_FAILED', '티 간격은 정수 분'
);
select throws_ok(
  $$select public.update_club_settings((select golf from tmp_c), '{"golf_split_min_groups": 31}')$$,
  'P0001', 'VALIDATION_FAILED', '두 코스 기준 조 수 범위 밖은 거부'
);
select throws_ok(
  $$select public.update_club_settings((select golf from tmp_c), '{"golf_course_labels": ["OUT"]}')$$,
  'P0001', 'VALIDATION_FAILED', '코스 이름은 정확히 2개'
);
select throws_ok(
  $$select public.update_club_settings((select golf from tmp_c), '{"golf_course_labels": ["OUT", "  "]}')$$,
  'P0001', 'VALIDATION_FAILED', '빈 코스 이름은 거부'
);
select throws_ok(
  $$select public.update_club_settings((select golf from tmp_c), '{"golf_split_min_groups": "6"}')$$,
  'P0001', 'VALIDATION_FAILED', '숫자가 아니면 거부'
);

select * from finish();
rollback;

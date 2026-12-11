-- T-007c: 클럽 기본 정보 수정 update_club (FR-A01)
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('a1111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','o@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('b2222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','m@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('c3333333-3333-4333-8333-333333333333','00000000-0000-0000-0000-000000000000','authenticated','authenticated','a@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());
insert into public.profiles(id,nickname) values
 ('a1111111-1111-4111-8111-111111111111','o'),
 ('b2222222-2222-4222-8222-222222222222','m'),
 ('c3333333-3333-4333-8333-333333333333','a');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.create_club('정보골프','golf','화성시','KR','event_first',null);
reset role;

create temporary table tmp_c as select (select id from clubs where name='정보골프') as club;
grant select on tmp_c to authenticated;
insert into club_members(club_id,user_id,role,status)
select club, 'b2222222-2222-4222-8222-222222222222'::uuid, 'member'::club_role, 'active'::member_status from tmp_c
union all
select club, 'c3333333-3333-4333-8333-333333333333'::uuid, 'admin'::club_role, 'active'::member_status from tmp_c;

-- 회원은 못 바꾼다
select test_as_user('b2222222-2222-4222-8222-222222222222');
select throws_ok(
  $$select public.update_club((select club from tmp_c), '{"name":"회원이 바꾼 이름"}'::jsonb)$$,
  'P0001', 'FORBIDDEN', '일반 회원은 클럽 정보를 바꿀 수 없다'
);
select throws_ok(
  $$update public.clubs set name = '직접 수정' where id = (select club from tmp_c)$$,
  '42501', null, 'clubs 테이블을 직접 고칠 수 없다'
);
reset role;

-- 운영진(admin)은 바꾼다
select test_as_user('c3333333-3333-4333-8333-333333333333');
select is(
  public.update_club((select club from tmp_c), jsonb_build_object(
    'name', '  새 이름 골프  ', 'intro', '매달 셋째 주 토요일', 'region', '수원시',
    'theme_color', '#1f5f8b'))->>'name',
  '새 이름 골프',
  '운영진이 이름을 바꾸면 앞뒤 공백을 지우고 저장한다'
);
reset role;
select is(
  (select row(intro, region, theme_color, sport)::text from clubs where id = (select club from tmp_c)),
  row('매달 셋째 주 토요일', '수원시', '#1f5f8b', 'golf')::text,
  '소개·지역·클럽 색을 저장하고 종목은 그대로'
);
select is(
  (select after->>'name' from audit_logs
   where club_id = (select club from tmp_c) and action = 'club.update'
   order by id desc limit 1),
  '새 이름 골프',
  '감사 로그에 바뀐 값이 남는다'
);
select is(
  (select before->>'name' from audit_logs
   where club_id = (select club from tmp_c) and action = 'club.update'
   order by id desc limit 1),
  '정보골프',
  '감사 로그에 바뀌기 전 값이 남는다'
);

-- 빠진 키는 그대로, 빈 소개·지역은 지운다
select test_as_user('a1111111-1111-4111-8111-111111111111');
select is(
  public.update_club((select club from tmp_c), '{"intro":"","region":"  "}'::jsonb)->>'name',
  '새 이름 골프',
  '이름을 보내지 않으면 그대로 둔다'
);
reset role;
select ok(
  (select intro is null and region is null and theme_color = '#1f5f8b' from clubs where id = (select club from tmp_c)),
  '빈 소개·지역은 비우고 보내지 않은 색은 그대로'
);

-- 검증
select test_as_user('a1111111-1111-4111-8111-111111111111');
select throws_ok(
  $$select public.update_club((select club from tmp_c), '{"name":"한"}'::jsonb)$$,
  'P0001', 'VALIDATION_FAILED', '이름은 2자 이상'
);
select throws_ok(
  $$select public.update_club((select club from tmp_c), jsonb_build_object('intro', repeat('가', 201)))$$,
  'P0001', 'VALIDATION_FAILED', '소개는 200자까지'
);
select throws_ok(
  $$select public.update_club((select club from tmp_c), '{"theme_color":"red"}'::jsonb)$$,
  'P0001', 'VALIDATION_FAILED', '클럽 색은 #RRGGBB'
);
select throws_ok(
  $$select public.update_club((select club from tmp_c), '{"sport":"tennis"}'::jsonb)$$,
  'P0001', 'VALIDATION_FAILED', '지원하지 않는 종목'
);

-- 기록이 없으면 종목을 바꿀 수 있다
select is(
  public.update_club((select club from tmp_c), '{"sport":"jokgu"}'::jsonb)->>'sport',
  'jokgu',
  '경기 기록이 없으면 종목을 바꿀 수 있다'
);
reset role;

-- 경기 기록이 하나라도 있으면 종목 변경 거부
insert into public.matches (club_id, sport, played_at, status, entered_by)
select club, 'jokgu', now(), 'void', 'a1111111-1111-4111-8111-111111111111' from tmp_c;

select test_as_user('a1111111-1111-4111-8111-111111111111');
select throws_ok(
  $$select public.update_club((select club from tmp_c), '{"sport":"golf"}'::jsonb)$$,
  'P0001', 'SPORT_LOCKED', '경기 기록이 하나라도 있으면(무효 처리 포함) 종목을 바꿀 수 없다'
);
select is(
  public.update_club((select club from tmp_c), '{"sport":"jokgu","name":"기록 있는 족구"}'::jsonb)->>'name',
  '기록 있는 족구',
  '기록이 있어도 같은 종목이면 다른 정보는 바꿀 수 있다'
);
reset role;

-- 다른 클럽 운영진도 못 바꾼다
select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.create_club('남의클럽','golf',null,'KR','event_first',null);
reset role;
select test_as_user('c3333333-3333-4333-8333-333333333333');
select throws_ok(
  $$select public.update_club((select id from clubs where name='남의클럽'), '{"name":"뺏은 이름"}'::jsonb)$$,
  'P0001', 'FORBIDDEN', '다른 클럽 운영진은 바꿀 수 없다'
);
reset role;

select * from finish();
rollback;

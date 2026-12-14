-- T-055y: 조편성 성별(gender)은 can_make_teams만, 일반 회원 FORBIDDEN
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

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
select public.create_club('성별조편성','golf',null,'KR','event_first',null);
reset role;

create temporary table tmp_c as
select (select id from clubs where name='성별조편성') as golf,
       date_trunc('hour', now()) + interval '3 days' as s;
grant select on tmp_c to authenticated;

insert into club_members(club_id,user_id,role,status)
select golf, 'b2222222-2222-4222-8222-222222222222', 'member', 'active' from tmp_c;

insert into events (id, club_id, kind, title, starts_at, created_by, round_kind)
select 'e9999999-9999-4999-8999-999999999999', golf, 'tournament', '월례회', s,
       'a1111111-1111-4111-8111-111111111111', 'field' from tmp_c;

insert into event_rsvps (event_id, user_id, status) values
 ('e9999999-9999-4999-8999-999999999999','a1111111-1111-4111-8111-111111111111','going'),
 ('e9999999-9999-4999-8999-999999999999','b2222222-2222-4222-8222-222222222222','going');

insert into member_private(club_id,user_id,gender,updated_by)
select golf, 'a1111111-1111-4111-8111-111111111111', 'male', 'a1111111-1111-4111-8111-111111111111' from tmp_c;
insert into member_private(club_id,user_id,gender,updated_by)
select golf, 'b2222222-2222-4222-8222-222222222222', 'female', 'a1111111-1111-4111-8111-111111111111' from tmp_c;

-- 기본값 any
select is(
  (select golf_gender_mix_default from club_settings where club_id = (select golf from tmp_c)),
  'any',
  'golf_gender_mix_default 기본 any'
);

-- 운영진이 기본값 변경
select test_as_user('a1111111-1111-4111-8111-111111111111');
select lives_ok(
  $$select public.update_club_settings(
      (select golf from tmp_c),
      '{"golf_gender_mix_default":"same"}'::jsonb
    )$$,
  '운영진은 golf_gender_mix_default 변경 가능'
);
select is(
  (select golf_gender_mix_default from club_settings where club_id = (select golf from tmp_c)),
  'same',
  'golf_gender_mix_default=same 저장'
);

select throws_ok(
  $$select public.update_club_settings(
      (select golf from tmp_c),
      '{"golf_gender_mix_default":"both"}'::jsonb
    )$$,
  'P0001', 'VALIDATION_FAILED',
  '잘못된 gender_mix 기본값은 VALIDATION_FAILED'
);

-- 권한자: gender 포함 조회
select results_eq(
  $$select user_id, gender from public.list_group_handicaps('e9999999-9999-4999-8999-999999999999') order by user_id$$,
  $$values
    ('a1111111-1111-4111-8111-111111111111'::uuid, 'male'::text),
    ('b2222222-2222-4222-8222-222222222222'::uuid, 'female'::text)$$,
  '조편성 권한자는 gender만 함께 본다'
);

select ok(
  not exists (
    select 1
    from information_schema.routines r
    join information_schema.parameters p
      on p.specific_name = r.specific_name
     and p.specific_schema = r.specific_schema
    where r.routine_schema = 'public'
      and r.routine_name = 'list_group_handicaps'
      and p.parameter_mode = 'OUT'
      and p.parameter_name in ('birth_year', 'joined_year', 'tags', 'memo')
  ),
  'list_group_handicaps OUT에 birth_year 등 민감 필드 없음'
);

select ok(
  exists (
    select 1
    from information_schema.parameters p
    join information_schema.routines r
      on p.specific_name = r.specific_name
     and p.specific_schema = r.specific_schema
    where r.routine_schema = 'public'
      and r.routine_name = 'list_group_handicaps'
      and p.parameter_mode = 'OUT'
      and p.parameter_name = 'gender'
  ),
  'list_group_handicaps OUT에 gender 있음'
);

-- 일반 회원 FORBIDDEN
select test_as_user('b2222222-2222-4222-8222-222222222222');
select throws_ok(
  $$select * from public.list_group_handicaps('e9999999-9999-4999-8999-999999999999')$$,
  'P0001', 'FORBIDDEN',
  '일반 회원은 gender·핸디 목록 FORBIDDEN'
);

-- 일반 회원은 설정 변경 불가
select throws_ok(
  $$select public.update_club_settings(
      (select golf from tmp_c),
      '{"golf_gender_mix_default":"mixed"}'::jsonb
    )$$,
  'P0001', 'FORBIDDEN',
  '일반 회원은 golf_gender_mix_default 변경 FORBIDDEN'
);

-- EXECUTE grant 존재
select ok(
  has_function_privilege('authenticated', 'public.list_group_handicaps(uuid)', 'execute'),
  'authenticated에 list_group_handicaps EXECUTE'
);

-- 족구 all_members: 일반 회원이 핸디 목록은 볼 수 있어도 gender는 null
select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.create_club('족구성별차단','jokgu',null,'KR','event_first',null);
reset role;

create temporary table tmp_j as
select (select id from clubs where name='족구성별차단') as jokgu,
       date_trunc('hour', now()) + interval '4 days' as s;
grant select on tmp_j to authenticated;

insert into club_members(club_id,user_id,role,status)
select jokgu, 'b2222222-2222-4222-8222-222222222222', 'member', 'active' from tmp_j;

update club_settings set team_making_policy = 'all_members'
where club_id = (select jokgu from tmp_j);

insert into events (id, club_id, kind, title, starts_at, created_by)
select 'e8888888-8888-4888-8888-888888888888', jokgu, 'regular', '정모', s,
       'a1111111-1111-4111-8111-111111111111' from tmp_j;

insert into event_rsvps (event_id, user_id, status) values
 ('e8888888-8888-4888-8888-888888888888','a1111111-1111-4111-8111-111111111111','going'),
 ('e8888888-8888-4888-8888-888888888888','b2222222-2222-4222-8222-222222222222','going');

insert into member_private(club_id,user_id,gender,updated_by)
select jokgu, 'a1111111-1111-4111-8111-111111111111', 'male', 'a1111111-1111-4111-8111-111111111111' from tmp_j;
insert into member_private(club_id,user_id,gender,updated_by)
select jokgu, 'b2222222-2222-4222-8222-222222222222', 'female', 'a1111111-1111-4111-8111-111111111111' from tmp_j;

select test_as_user('b2222222-2222-4222-8222-222222222222');
select results_eq(
  $$select user_id, gender from public.list_group_handicaps('e8888888-8888-4888-8888-888888888888') order by user_id$$,
  $$values
    ('a1111111-1111-4111-8111-111111111111'::uuid, null::text),
    ('b2222222-2222-4222-8222-222222222222'::uuid, null::text)$$,
  '족구 all_members 클럽 일반 회원: gender null'
);

select * from finish();
rollback;

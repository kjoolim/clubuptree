-- T-043a: 골프 조편성 — 조별 티타임·코스, 조편성용 핸디, 4인 10조 (FR-B13·B15·B17)
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('a1111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','o@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('b2222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','m@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('c3333333-3333-4333-8333-333333333333','00000000-0000-0000-0000-000000000000','authenticated','authenticated','x@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('d4444444-4444-4444-8444-444444444444','00000000-0000-0000-0000-000000000000','authenticated','authenticated','n@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());
insert into public.profiles(id,nickname) values
 ('a1111111-1111-4111-8111-111111111111','o'),
 ('b2222222-2222-4222-8222-222222222222','m'),
 ('c3333333-3333-4333-8333-333333333333','x'),
 ('d4444444-4444-4444-8444-444444444444','n');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.create_club('조편성골프','golf',null,'KR','event_first',null);
reset role;

create temporary table tmp_c as
select (select id from clubs where name='조편성골프') as golf,
       date_trunc('hour', now()) + interval '3 days' as s;
grant select on tmp_c to authenticated;

insert into club_members(club_id,user_id,role,status)
select golf, u, 'member', 'active' from tmp_c,
  unnest(array['b2222222-2222-4222-8222-222222222222','d4444444-4444-4444-8444-444444444444']::uuid[]) u;

insert into events (id, club_id, kind, title, starts_at, created_by, round_kind)
select 'e5555555-5555-4555-8555-555555555555', golf, 'tournament', '월례회', s,
       'a1111111-1111-4111-8111-111111111111', 'field' from tmp_c;
insert into events (id, club_id, kind, title, starts_at, created_by)
select 'e6666666-6666-4666-8666-666666666666', golf, 'regular', '정기 스크린', s,
       'a1111111-1111-4111-8111-111111111111' from tmp_c;

insert into event_rsvps (event_id, user_id, status)
select e, u, 'going'
from unnest(array['e5555555-5555-4555-8555-555555555555','e6666666-6666-4666-8666-666666666666']::uuid[]) e,
     unnest(array['a1111111-1111-4111-8111-111111111111','b2222222-2222-4222-8222-222222222222']::uuid[]) u;
insert into event_rsvps (event_id, user_id, status) values
 ('e5555555-5555-4555-8555-555555555555','d4444444-4444-4444-8444-444444444444','not_going'),
 ('e6666666-6666-4666-8666-666666666666','d4444444-4444-4444-8444-444444444444','going');

insert into player_ratings (club_id, user_id, metric, value, games, provisional)
select golf, u, m, v, 5, false from tmp_c, (values
  ('a1111111-1111-4111-8111-111111111111'::uuid, 'handicap_screen'::rating_metric, 8.0),
  ('a1111111-1111-4111-8111-111111111111'::uuid, 'handicap_field'::rating_metric, 11.0),
  ('b2222222-2222-4222-8222-222222222222'::uuid, 'handicap_screen'::rating_metric, 20.0),
  ('b2222222-2222-4222-8222-222222222222'::uuid, 'handicap_field'::rating_metric, 23.0)
) as r(u, m, v);

insert into handicap_policies (id, club_id, name, base)
select 'f7777777-7777-4777-8777-777777777777', golf, '기본', 'club_field' from tmp_c;
insert into handicap_snapshots (event_id, user_id, policy_id, base_value, final_value)
values ('e5555555-5555-4555-8555-555555555555', 'b2222222-2222-4222-8222-222222222222',
        'f7777777-7777-4777-8777-777777777777', 23, 25);

-- 조편성용 핸디
select test_as_user('a1111111-1111-4111-8111-111111111111');

select results_eq(
  $$select user_id, handicap, source, provisional from public.list_group_handicaps('e5555555-5555-4555-8555-555555555555') order by user_id$$,
  $$values
    ('a1111111-1111-4111-8111-111111111111'::uuid, 11.0::numeric, 'handicap_field', false),
    ('b2222222-2222-4222-8222-222222222222'::uuid, 25::numeric, 'snapshot', false)$$,
  '필드 월례회: 고정 핸디가 있으면 그 값, 없으면 필드 클럽 핸디캡 (불참 제외)'
);

select results_eq(
  $$select user_id, handicap, source, provisional from public.list_group_handicaps('e6666666-6666-4666-8666-666666666666') order by user_id$$,
  $$values
    ('a1111111-1111-4111-8111-111111111111'::uuid, 8.0::numeric, 'handicap_screen', false),
    ('b2222222-2222-4222-8222-222222222222'::uuid, 20.0::numeric, 'handicap_screen', false),
    ('d4444444-4444-4444-8444-444444444444'::uuid, null::numeric, null::text, true)$$,
  '라운드 종류가 없으면 스크린 핸디캡, 기록이 없으면 null·배치 중'
);

select test_as_user('b2222222-2222-4222-8222-222222222222');
select throws_ok(
  $$select * from public.list_group_handicaps('e6666666-6666-4666-8666-666666666666')$$,
  'P0001', 'FORBIDDEN',
  '조편성 권한이 없으면 핸디 목록을 못 본다'
);

-- 4인 10조 저장 + 조별 티타임·코스
select test_as_user('a1111111-1111-4111-8111-111111111111');
create temporary table tmp_sheet (id uuid, version int);
grant all on tmp_sheet to authenticated;

select lives_ok(
  $q$insert into tmp_sheet
     select (r->>'sheet_id')::uuid, (r->>'version')::int from (
       select public.save_team_sheet(jsonb_build_object(
         'event_id', 'e5555555-5555-4555-8555-555555555555', 'kind', 'golf_groups', 'mode', 'manual',
         'team_count', 10,
         'slots', jsonb_build_array(
           jsonb_build_object('user_id', 'a1111111-1111-4111-8111-111111111111', 'team_no', 1, 'is_captain', true),
           jsonb_build_object('user_id', 'b2222222-2222-4222-8222-222222222222', 'team_no', 10)
         ),
         'groups', jsonb_build_array(
           jsonb_build_object('group_no', 1, 'tee_time', '2026-12-20T07:12:00+09:00', 'start_course', 'OUT'),
           jsonb_build_object('group_no', 10, 'tee_time', '2026-12-20T08:15:00+09:00', 'start_course', ' IN ')
         )
       )) as r
     ) x$q$,
  '10조 조편성을 티타임·코스와 함께 저장한다'
);

select results_eq(
  $$select group_no, tee_time, start_course from team_sheet_groups where sheet_id = (select id from tmp_sheet) order by group_no$$,
  $$values (1, '2026-12-19T22:12:00Z'::timestamptz, 'OUT'), (10, '2026-12-19T23:15:00Z'::timestamptz, 'IN')$$,
  '조별 티타임·시작 코스가 저장된다(앞뒤 공백 제거)'
);

select lives_ok(
  $q$select public.save_team_sheet(jsonb_build_object(
       'sheet_id', (select id from tmp_sheet), 'event_id', 'e5555555-5555-4555-8555-555555555555',
       'kind', 'golf_groups', 'team_count', 10, 'expected_version', 1,
       'slots', jsonb_build_array(
         jsonb_build_object('user_id', 'a1111111-1111-4111-8111-111111111111', 'team_no', 2)
       )
     ))$q$,
  'groups 없이 저장해도 된다'
);
select is(
  (select count(*)::int from team_sheet_groups where sheet_id = (select id from tmp_sheet)),
  2,
  'groups 키가 없으면 조별 티타임·코스를 그대로 둔다'
);

select throws_ok(
  $q$select public.save_team_sheet(jsonb_build_object(
       'sheet_id', (select id from tmp_sheet), 'event_id', 'e5555555-5555-4555-8555-555555555555',
       'kind', 'golf_groups', 'team_count', 10, 'expected_version', 2,
       'groups', jsonb_build_array(jsonb_build_object('group_no', 11, 'tee_time', '2026-12-20T09:00:00+09:00'))
     ))$q$,
  'P0001', 'VALIDATION_FAILED',
  '조 수보다 큰 조 번호는 거절한다'
);
select throws_ok(
  $q$select public.save_team_sheet(jsonb_build_object(
       'sheet_id', (select id from tmp_sheet), 'event_id', 'e5555555-5555-4555-8555-555555555555',
       'kind', 'golf_groups', 'team_count', 10, 'expected_version', 2,
       'groups', jsonb_build_array(jsonb_build_object('group_no', 1, 'start_course', repeat('가', 21)))
     ))$q$,
  'P0001', 'VALIDATION_FAILED',
  '시작 코스는 20자까지'
);
select throws_ok(
  $q$select public.save_team_sheet(jsonb_build_object(
       'event_id', 'e6666666-6666-4666-8666-666666666666', 'kind', 'golf_groups', 'team_count', 13
     ))$q$,
  'P0001', 'VALIDATION_FAILED',
  '조는 12개까지'
);
select lives_ok(
  $q$select public.save_team_sheet(jsonb_build_object(
       'sheet_id', (select id from tmp_sheet), 'event_id', 'e5555555-5555-4555-8555-555555555555',
       'kind', 'golf_groups', 'team_count', 10, 'expected_version', 2, 'groups', '[]'::jsonb
     ))$q$,
  '빈 groups로 저장하면'
);
select is(
  (select count(*)::int from team_sheet_groups where sheet_id = (select id from tmp_sheet)),
  0,
  '조별 티타임·코스를 모두 지운다'
);

-- RLS·grant
select public.save_team_sheet(jsonb_build_object(
  'sheet_id', (select id from tmp_sheet), 'event_id', 'e5555555-5555-4555-8555-555555555555',
  'kind', 'golf_groups', 'team_count', 10, 'expected_version', 3,
  'groups', jsonb_build_array(jsonb_build_object('group_no', 1, 'tee_time', '2026-12-20T07:12:00+09:00'))
));
-- 회원 조회는 확정+공개된 표만 (미공개 0행은 0092)
select public.finalize_team_sheet(
  (select id from tmp_sheet),
  jsonb_build_object('mode', 'on_finalize')
);

select test_as_user('b2222222-2222-4222-8222-222222222222');
select is(
  (select count(*)::int from team_sheet_groups where sheet_id = (select id from tmp_sheet)),
  1,
  '회원은 조별 티타임을 본다'
);
select throws_ok(
  $q$insert into team_sheet_groups (sheet_id, group_no) values ((select id from tmp_sheet), 2)$q$,
  '42501', null,
  '회원은 조별 티타임을 직접 쓰지 못한다'
);

select test_as_user('c3333333-3333-4333-8333-333333333333');
select is(
  (select count(*)::int from team_sheet_groups),
  0,
  '클럽 밖 사용자는 조별 티타임을 못 본다'
);
select ok(
  not has_table_privilege('anon', 'public.team_sheet_groups', 'SELECT'),
  'anon은 조별 티타임 권한이 없다'
);

select * from finish();
rollback;

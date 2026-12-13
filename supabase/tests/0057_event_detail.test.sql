-- T-021a: 일정 상세 — 진행자 이름, 미정·불참 수, 편성 상태 (SCR-102, FR-A05)
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('a1111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','o@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('b2222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','m@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('c3333333-3333-4333-8333-333333333333','00000000-0000-0000-0000-000000000000','authenticated','authenticated','x@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('d4444444-4444-4444-8444-444444444444','00000000-0000-0000-0000-000000000000','authenticated','authenticated','n@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());
insert into public.profiles(id,nickname) values
 ('a1111111-1111-4111-8111-111111111111','운영'),
 ('b2222222-2222-4222-8222-222222222222','성민'),
 ('c3333333-3333-4333-8333-333333333333','외부'),
 ('d4444444-4444-4444-8444-444444444444','도윤');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.create_club('상세족구','jokgu',null,'KR','event_first',null);
reset role;

create temporary table tmp_c as select (select id from clubs where name='상세족구') as club;
grant select on tmp_c to authenticated;
insert into club_members(club_id,user_id,role,status,display_name)
select club, 'b2222222-2222-4222-8222-222222222222', 'member', 'active', '이성민' from tmp_c;
insert into club_members(club_id,user_id,role,status)
select club, 'd4444444-4444-4444-8444-444444444444', 'member', 'active' from tmp_c;

insert into events (id, club_id, kind, title, starts_at, created_by)
select 'e5555555-5555-4555-8555-555555555555', club, 'regular', '토요일 정기 모임',
       now() + interval '3 days', 'a1111111-1111-4111-8111-111111111111' from tmp_c;
insert into event_rsvps (event_id, user_id, status) values
 ('e5555555-5555-4555-8555-555555555555','a1111111-1111-4111-8111-111111111111','going'),
 ('e5555555-5555-4555-8555-555555555555','b2222222-2222-4222-8222-222222222222','maybe'),
 ('e5555555-5555-4555-8555-555555555555','d4444444-4444-4444-8444-444444444444','not_going');

select test_as_user('b2222222-2222-4222-8222-222222222222');
select is(
  public.get_event_detail('e5555555-5555-4555-8555-555555555555')->'facilitators',
  '[]'::jsonb, '진행자를 정하지 않으면 빈 목록'
);
select is(
  public.get_event_detail('e5555555-5555-4555-8555-555555555555')->>'team_sheet_status',
  null, '편성 전이면 편성 상태 없음'
);
select is(
  (public.get_event_detail('e5555555-5555-4555-8555-555555555555')->>'maybe_count')::int,
  1, '미정 수'
);
select is(
  (public.get_event_detail('e5555555-5555-4555-8555-555555555555')->>'not_going_count')::int,
  1, '불참 수'
);
select is(
  (public.get_event_detail('e5555555-5555-4555-8555-555555555555')->>'going_count')::int,
  1, '참석 수는 그대로'
);
reset role;

insert into event_facilitators (event_id, user_id) values
 ('e5555555-5555-4555-8555-555555555555','b2222222-2222-4222-8222-222222222222');
insert into team_sheets (event_id, club_id, kind, mode, team_count, status, created_by)
select 'e5555555-5555-4555-8555-555555555555', club, 'jokgu_teams', 'manual', 2, 'editing',
       'a1111111-1111-4111-8111-111111111111' from tmp_c;

select test_as_user('d4444444-4444-4444-8444-444444444444');
select is(
  public.get_event_detail('e5555555-5555-4555-8555-555555555555')->'facilitators',
  '[{"user_id": "b2222222-2222-4222-8222-222222222222", "name": "이성민"}]'::jsonb,
  '진행자는 클럽 표시 이름으로'
);
select is(
  public.get_event_detail('e5555555-5555-4555-8555-555555555555')->>'team_sheet_status',
  null, '편성 중은 회원에게 숨김'
);
reset role;

update team_sheets
set status = 'final',
    revealed_at = now(),
    updated_at = now() + interval '1 minute'
where event_id = 'e5555555-5555-4555-8555-555555555555';

select test_as_user('d4444444-4444-4444-8444-444444444444');
select is(
  public.get_event_detail('e5555555-5555-4555-8555-555555555555')->>'team_sheet_status',
  'final', '편성 확정'
);

select test_as_user('c3333333-3333-4333-8333-333333333333');
select throws_ok(
  $$select public.get_event_detail('e5555555-5555-4555-8555-555555555555')$$,
  'P0001', 'FORBIDDEN', '다른 클럽 사람은 볼 수 없다'
);

select * from finish();
rollback;

-- T-032: 편짜기 정책 매트릭스 · 서버 전용 쓰기 · Elo 재계산
begin;
create extension if not exists pgtap with schema extensions;
select plan(26);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('a0000000-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','admin@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('a0000000-0000-4000-8000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','fac@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('a0000000-0000-4000-8000-000000000003','00000000-0000-0000-0000-000000000000','authenticated','authenticated','mem1@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('a0000000-0000-4000-8000-000000000004','00000000-0000-0000-0000-000000000000','authenticated','authenticated','mem2@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('a0000000-0000-4000-8000-000000000005','00000000-0000-0000-0000-000000000000','authenticated','authenticated','out@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('a0000000-0000-4000-8000-000000000006','00000000-0000-0000-0000-000000000000','authenticated','authenticated','p3@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('a0000000-0000-4000-8000-000000000007','00000000-0000-0000-0000-000000000000','authenticated','authenticated','p4@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());

insert into public.profiles(id, nickname) values
 ('a0000000-0000-4000-8000-000000000001','admin'),
 ('a0000000-0000-4000-8000-000000000002','fac'),
 ('a0000000-0000-4000-8000-000000000003','mem1'),
 ('a0000000-0000-4000-8000-000000000004','mem2'),
 ('a0000000-0000-4000-8000-000000000005','out'),
 ('a0000000-0000-4000-8000-000000000006','p3'),
 ('a0000000-0000-4000-8000-000000000007','p4');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('a0000000-0000-4000-8000-000000000001');
select public.create_club('매치클럽','jokgu',null,'KR','event_first',null);

create temporary table tmp_club as select id from clubs where name='매치클럽';

-- 회원 추가
set local role postgres;
insert into club_members(club_id, user_id, role, status, display_name)
select (select id from tmp_club), u, 'member', 'active', n
from (values
  ('a0000000-0000-4000-8000-000000000002'::uuid,'fac'),
  ('a0000000-0000-4000-8000-000000000003'::uuid,'mem1'),
  ('a0000000-0000-4000-8000-000000000004'::uuid,'mem2'),
  ('a0000000-0000-4000-8000-000000000006'::uuid,'p3'),
  ('a0000000-0000-4000-8000-000000000007'::uuid,'p4')
) v(u,n);
update club_members set is_facilitator = true
where club_id = (select id from tmp_club)
  and user_id = 'a0000000-0000-4000-8000-000000000002';

-- 일정 2개
select test_as_user('a0000000-0000-4000-8000-000000000001');
select public.upsert_event(jsonb_build_object(
  'club_id', (select id from tmp_club),
  'title', '정모A',
  'starts_at', now() + interval '1 day',
  'capacity', 16
));
select public.upsert_event(jsonb_build_object(
  'club_id', (select id from tmp_club),
  'title', '정모B',
  'starts_at', now() + interval '2 day',
  'capacity', 16
));

create temporary table tmp_ev as
select id, title from events where club_id = (select id from tmp_club);

set local role postgres;
insert into event_facilitators(event_id, user_id)
select id, 'a0000000-0000-4000-8000-000000000003'
from tmp_ev where title = '정모A';

-- 정책 admins_only (기본) — 비골프 클럽
select test_as_user('a0000000-0000-4000-8000-000000000001');
select ok(public.can_make_teams((select id from tmp_ev where title='정모A')), 'TC-DB-TEAM admin admins_only');

select test_as_user('a0000000-0000-4000-8000-000000000002');
select ok(not public.can_make_teams((select id from tmp_ev where title='정모A')), 'TC-DB-TEAM fac admins_only 거부');

select test_as_user('a0000000-0000-4000-8000-000000000003');
select ok(not public.can_make_teams((select id from tmp_ev where title='정모A')), 'TC-DB-TEAM 진행자 admins_only 거부');

select test_as_user('a0000000-0000-4000-8000-000000000004');
select ok(not public.can_make_teams((select id from tmp_ev where title='정모A')), 'TC-DB-TEAM mem admins_only 거부');

select test_as_user('a0000000-0000-4000-8000-000000000005');
select ok(not public.can_make_teams((select id from tmp_ev where title='정모A')), 'TC-DB-TEAM outsider 거부');

-- admins_and_facilitators
set local role postgres;
update club_settings set team_making_policy = 'admins_and_facilitators'
where club_id = (select id from tmp_club);

select test_as_user('a0000000-0000-4000-8000-000000000001');
select ok(public.can_make_teams((select id from tmp_ev where title='정모A')), 'admin facilitators');

select test_as_user('a0000000-0000-4000-8000-000000000002');
select ok(public.can_make_teams((select id from tmp_ev where title='정모A')), '상시 fac facilitators');

select test_as_user('a0000000-0000-4000-8000-000000000003');
select ok(public.can_make_teams((select id from tmp_ev where title='정모A')), '일정 진행자 facilitators');

select test_as_user('a0000000-0000-4000-8000-000000000003');
select ok(not public.can_make_teams((select id from tmp_ev where title='정모B')), 'TC-DB-TEAM-16 다른 일정 거부');

select test_as_user('a0000000-0000-4000-8000-000000000004');
select ok(not public.can_make_teams((select id from tmp_ev where title='정모A')), 'mem facilitators 거부');

-- all_members
set local role postgres;
update club_settings set team_making_policy = 'all_members'
where club_id = (select id from tmp_club);

select test_as_user('a0000000-0000-4000-8000-000000000004');
select ok(public.can_make_teams((select id from tmp_ev where title='정모A')), 'mem all_members');

select test_as_user('a0000000-0000-4000-8000-000000000005');
select ok(not public.can_make_teams((select id from tmp_ev where title='정모A')), 'outsider all_members 거부');

-- 골프: 운영진·경기위원장·지정회원만. 일정 진행자·일반회원 거부
select test_as_user('a0000000-0000-4000-8000-000000000001');
select public.create_club('골프권한클럽','golf',null,'KR','event_first',null);

reset role;
create temporary table tmp_golf as select id from clubs where name='골프권한클럽';
grant select on tmp_golf to authenticated;
insert into club_members(club_id, user_id, role, status, display_name)
select (select id from tmp_golf), u, 'member', 'active', n
from (values
  ('a0000000-0000-4000-8000-000000000002'::uuid,'fac'),
  ('a0000000-0000-4000-8000-000000000003'::uuid,'mem1'),
  ('a0000000-0000-4000-8000-000000000004'::uuid,'mem2')
) v(u,n);

select test_as_user('a0000000-0000-4000-8000-000000000001');
select public.upsert_event(jsonb_build_object(
  'club_id', (select id from tmp_golf),
  'title', '골프월례',
  'starts_at', now() + interval '3 day',
  'capacity', 16
));

create temporary table tmp_golf_ev as
select id from events where club_id = (select id from tmp_golf) and title = '골프월례';
grant select on tmp_golf_ev to authenticated;

reset role;
insert into event_facilitators(event_id, user_id)
select id, 'a0000000-0000-4000-8000-000000000003' from tmp_golf_ev;

select test_as_user('a0000000-0000-4000-8000-000000000001');
select ok(public.can_make_teams((select id from tmp_golf_ev)), '골프 운영진 허용');

set local role postgres;
update club_members set match_chair = true
where club_id = (select id from tmp_golf)
  and user_id = 'a0000000-0000-4000-8000-000000000004';

select test_as_user('a0000000-0000-4000-8000-000000000004');
select ok(public.can_make_teams((select id from tmp_golf_ev)), '골프 경기위원장 허용');

set local role postgres;
update club_members set match_chair = false
where club_id = (select id from tmp_golf)
  and user_id = 'a0000000-0000-4000-8000-000000000004';
update club_settings set group_makers = array['a0000000-0000-4000-8000-000000000002'::uuid]
where club_id = (select id from tmp_golf);

select test_as_user('a0000000-0000-4000-8000-000000000002');
select ok(public.can_make_teams((select id from tmp_golf_ev)), '골프 지정회원 허용');

select test_as_user('a0000000-0000-4000-8000-000000000003');
select ok(not public.can_make_teams((select id from tmp_golf_ev)), '골프 일정 진행자 거부');

select test_as_user('a0000000-0000-4000-8000-000000000004');
select ok(not public.can_make_teams((select id from tmp_golf_ev)), '골프 일반회원 거부');

-- save_team_sheet + CONFLICT_VERSION
select test_as_user('a0000000-0000-4000-8000-000000000001');
select lives_ok(
  format(
    $q$select public.save_team_sheet(jsonb_build_object(
      'event_id', %L::uuid,
      'kind', 'jokgu_teams',
      'mode', 'manual',
      'team_count', 2,
      'slots', jsonb_build_array(
        jsonb_build_object('user_id','a0000000-0000-4000-8000-000000000001','team_no',1),
        jsonb_build_object('user_id','a0000000-0000-4000-8000-000000000002','team_no',1),
        jsonb_build_object('user_id','a0000000-0000-4000-8000-000000000003','team_no',2),
        jsonb_build_object('user_id','a0000000-0000-4000-8000-000000000004','team_no',2)
      )
    ))$q$,
    (select id from tmp_ev where title='정모A')
  ),
  'save_team_sheet 성공'
);

create temporary table tmp_sheet as
select id, version from team_sheets where event_id = (select id from tmp_ev where title='정모A');

select throws_ok(
  format(
    $q$select public.save_team_sheet(jsonb_build_object(
      'sheet_id', %L::uuid,
      'event_id', %L::uuid,
      'expected_version', 99,
      'team_count', 2,
      'slots', '[]'::jsonb
    ))$q$,
    (select id from tmp_sheet),
    (select id from tmp_ev where title='정모A')
  ),
  'P0001',
  'CONFLICT_VERSION',
  'TC-DB-TEAM-17 CONFLICT_VERSION'
);

-- P6: 클라이언트가 player_ratings 직접 쓰기 거부
select test_as_user('a0000000-0000-4000-8000-000000000001');
select throws_ok(
  format(
    $q$insert into player_ratings(club_id,user_id,metric,value,games,provisional)
    values (%L::uuid,'a0000000-0000-4000-8000-000000000001','elo',1600,1,false)$q$,
    (select id from tmp_club)
  ),
  '42501',
  null,
  'P6 player_ratings insert 거부'
);

-- Elo apply + rebuild (postgres). 참가자 먼저 넣은 뒤 confirmed로 전환
set local role postgres;
reset role;

create temporary table tmp_match as
select gen_random_uuid() as id;
grant select on tmp_match to authenticated;

insert into matches (
  id, club_id, sport, event_id, played_at, status, entered_by, entered_as_admin
) values (
  (select id from tmp_match),
  (select id from tmp_club),
  'jokgu',
  (select id from tmp_ev where title='정모A'),
  now() - interval '1 hour',
  'pending',
  'a0000000-0000-4000-8000-000000000001',
  true
);

insert into match_participants(match_id, user_id, side, result) values
 ((select id from tmp_match),'a0000000-0000-4000-8000-000000000001',1,1),
 ((select id from tmp_match),'a0000000-0000-4000-8000-000000000002',1,1),
 ((select id from tmp_match),'a0000000-0000-4000-8000-000000000003',2,0),
 ((select id from tmp_match),'a0000000-0000-4000-8000-000000000004',2,0);

update matches set status = 'confirmed' where id = (select id from tmp_match);
select is(
  (select count(*)::int from rating_events where match_id = (select id from tmp_match)),
  4,
  '확정 삽입 시 rating_events 4행'
);

select is(
  (select value from player_ratings
   where club_id = (select id from tmp_club)
     and user_id = 'a0000000-0000-4000-8000-000000000001'
     and metric = 'elo'),
  1520.0,
  'TC 1500vs1500 K40 승 → 1520'
);

select is(
  (select value from player_ratings
   where club_id = (select id from tmp_club)
     and user_id = 'a0000000-0000-4000-8000-000000000003'
     and metric = 'elo'),
  1480.0,
  '패배 K40 → 1480'
);

-- rebuild 동일성
select public.rebuild_ratings((select id from tmp_club), 'elo');

select is(
  (select value from player_ratings
   where club_id = (select id from tmp_club)
     and user_id = 'a0000000-0000-4000-8000-000000000001'
     and metric = 'elo'),
  1520.0,
  'TC-DB-MT-07 rebuild 후 동일'
);

select is(
  (select count(*)::int from rating_events where club_id = (select id from tmp_club) and metric = 'elo'),
  4,
  'rebuild 후 rating_events 4행'
);

-- authenticated는 apply_match_rating 실행 불가
select test_as_user('a0000000-0000-4000-8000-000000000001');
select throws_ok(
  format($q$select public.apply_match_rating(%L::uuid)$q$, (select id from tmp_match)),
  '42501',
  null,
  'apply_match_rating 클라이언트 거부'
);

select * from finish();
rollback;

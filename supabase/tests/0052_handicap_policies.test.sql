-- T-046: handicap_policies · freeze · TC-DB-HS-01
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('f1000000-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ho@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('f1000000-0000-4000-8000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','hm@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());

insert into public.profiles(id, nickname) values
 ('f1000000-0000-4000-8000-000000000001','owner'),
 ('f1000000-0000-4000-8000-000000000002','player');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('f1000000-0000-4000-8000-000000000001');
select public.create_club('핸디클럽','golf',null,'KR','event_first',null);
create temporary table tmp_club as select id as club_id from clubs where name='핸디클럽';

set local role postgres;
insert into club_members(club_id,user_id,role,status)
select club_id,'f1000000-0000-4000-8000-000000000002','member','active' from tmp_club;
insert into member_private(club_id,user_id,birth_year)
select club_id,'f1000000-0000-4000-8000-000000000002', 1960 from tmp_club;
insert into player_ratings(club_id,user_id,metric,value,provisional,updated_at)
select club_id,'f1000000-0000-4000-8000-000000000002','handicap_screen',10,false,now() from tmp_club;

select test_as_user('f1000000-0000-4000-8000-000000000001');
create temporary table tmp_policy as
select public.upsert_handicap_policy(jsonb_build_object(
  'club_id', (select club_id from tmp_club),
  'name', '월례 기본',
  'base', 'club_screen',
  'combine', 'sum',
  'rules', jsonb_build_array(jsonb_build_object(
    'id','r60','label','60세 이상','when',jsonb_build_object('age_gte',60),'adjust',jsonb_build_object('op','add','value',2)
  )),
  'is_default', true
)) as pid;

create temporary table tmp_event as
select public.upsert_event(jsonb_build_object(
  'club_id', (select club_id from tmp_club),
  'kind', 'tournament',
  'title', '12월 월례',
  'starts_at', '2025-12-01T09:00:00Z',
  'handicap_policy_id', (select pid from tmp_policy)
)) as eid;

set local role postgres;
update events set handicap_policy_id = (select pid from tmp_policy)
where id = (select eid from tmp_event);

insert into event_rsvps(event_id,user_id,status)
select eid,'f1000000-0000-4000-8000-000000000002','going' from tmp_event;

select test_as_user('f1000000-0000-4000-8000-000000000001');
select lives_ok(
  format($q$select public.freeze_handicap_snapshot(%L::uuid)$q$, (select eid from tmp_event)),
  'freeze_handicap_snapshot'
);

select is(
  (select final_value::numeric from handicap_snapshots
   where event_id = (select eid from tmp_event)
     and user_id = 'f1000000-0000-4000-8000-000000000002'),
  12::numeric,
  '스냅샷 핸디 10+2'
);

-- 골프 스코어 (이벤트 연결)
set local role postgres;
insert into matches(id,club_id,event_id,sport,status,entered_by,played_at)
values (
  'f2000000-0000-4000-8000-000000000099',
  (select club_id from tmp_club),
  (select eid from tmp_event),
  'golf',
  'confirmed',
  'f1000000-0000-4000-8000-000000000001',
  now()
);
insert into golf_rounds(match_id,round_kind,course_name,holes,par)
values ('f2000000-0000-4000-8000-000000000099','screen','Test',18,72);
insert into match_participants(match_id,user_id,side,result)
values ('f2000000-0000-4000-8000-000000000099','f1000000-0000-4000-8000-000000000002',1,null);
insert into golf_scores(match_id,user_id,gross)
values ('f2000000-0000-4000-8000-000000000099','f1000000-0000-4000-8000-000000000002',90);

select test_as_user('f1000000-0000-4000-8000-000000000002');
create temporary table tmp_stand1 as
select public.get_tournament_standings((select eid from tmp_event), 'net') as rows;

select is(
  (select (rows->0->>'net')::int from tmp_stand1),
  78,
  'TC-DB-HS-01 고정 후 네트 78'
);

set local role postgres;
update member_private set birth_year = 1990
where club_id = (select club_id from tmp_club)
  and user_id = 'f1000000-0000-4000-8000-000000000002';

select test_as_user('f1000000-0000-4000-8000-000000000002');
select is(
  (select (public.get_tournament_standings((select eid from tmp_event), 'net')->0->>'net')::int),
  78,
  'TC-DB-HS-01 출생연도 변경 후에도 네트 불변'
);

select * from finish();
rollback;

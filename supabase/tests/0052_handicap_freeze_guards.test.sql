-- T-046: freeze re-lock + snapshot RLS
begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('a1000000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000000','authenticated','authenticated','fo@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('a1000000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000000','authenticated','authenticated','fm@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());

insert into public.profiles(id, nickname) values
 ('a1000000-0000-4000-8000-000000000011','owner'),
 ('a1000000-0000-4000-8000-000000000012','player');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('a1000000-0000-4000-8000-000000000011');
select public.create_club('동결클럽','golf',null,'KR','event_first',null);
create temporary table tmp_club as select id as club_id from clubs where name='동결클럽';

set local role postgres;
insert into club_members(club_id,user_id,role,status)
select club_id,'a1000000-0000-4000-8000-000000000012','member','active' from tmp_club;
insert into member_private(club_id,user_id,birth_year,gender,tags)
select club_id,'a1000000-0000-4000-8000-000000000012', 1960, 'male', array['신입'] from tmp_club;
insert into player_ratings(club_id,user_id,metric,value,provisional,updated_at)
select club_id,'a1000000-0000-4000-8000-000000000012','handicap_screen',10,false,now() from tmp_club;

select test_as_user('a1000000-0000-4000-8000-000000000011');
create temporary table tmp_policy as
select public.upsert_handicap_policy(jsonb_build_object(
  'club_id', (select club_id from tmp_club),
  'name', '기본',
  'base', 'club_screen',
  'combine', 'sum',
  'rules', '[]'::jsonb,
  'is_default', true
)) as pid;

create temporary table tmp_event as
select public.upsert_event(jsonb_build_object(
  'club_id', (select club_id from tmp_club),
  'kind', 'tournament',
  'title', '동결대회',
  'starts_at', (now() + interval '1 day')::text,
  'handicap_policy_id', (select pid from tmp_policy)
)) as eid;

set local role postgres;
update events set handicap_policy_id = (select pid from tmp_policy), starts_at = now() + interval '1 day'
where id = (select eid from tmp_event);
insert into event_rsvps(event_id,user_id,status)
select eid,'a1000000-0000-4000-8000-000000000012','going' from tmp_event;

select test_as_user('a1000000-0000-4000-8000-000000000011');
select lives_ok(
  format($q$select public.freeze_handicap_snapshot(%L::uuid)$q$, (select eid from tmp_event)),
  'first freeze ok'
);

-- 사유 없는 재고정 거부
select throws_ok(
  format($q$select public.freeze_handicap_snapshot(%L::uuid)$q$, (select eid from tmp_event)),
  'P0001',
  'VALIDATION_FAILED',
  'refreeze without reason rejected'
);

-- 사유 있는 재고정 허용
select lives_ok(
  format($q$select public.freeze_handicap_snapshot(%L::uuid, '[]'::jsonb, '정책 수정')$q$, (select eid from tmp_event)),
  'refreeze with reason ok'
);

select is(
  (select count(*)::int from audit_logs where action = 'handicap.refreeze' and club_id = (select club_id from tmp_club)),
  1,
  'refreeze audit log'
);

-- 다른 회원은 남의 스냅샷 행을 직접 select 못 함
select test_as_user('a1000000-0000-4000-8000-000000000012');
select is(
  (select count(*)::int from handicap_snapshots
    where event_id = (select eid from tmp_event)
      and user_id = 'a1000000-0000-4000-8000-000000000011'),
  0,
  'member cannot read other snapshots via RLS'
);

select * from finish();
rollback;

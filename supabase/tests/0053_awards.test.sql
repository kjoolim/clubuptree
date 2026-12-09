-- T-047: award_grants RPC · TC-DB-AW-01/02
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('a1111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','aw@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('b2222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','m@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());

insert into public.profiles(id, nickname) values
 ('a1111111-1111-4111-8111-111111111111','owner'),
 ('b2222222-2222-4222-8222-222222222222','mem');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.create_club('시상클럽','golf',null,'KR','event_first',null);
create temporary table tmp_club as select id as club_id from clubs where name='시상클럽';

set local role postgres;
insert into club_members(club_id,user_id,role,status)
select club_id,'b2222222-2222-4222-8222-222222222222','member','active' from tmp_club;

select test_as_user('a1111111-1111-4111-8111-111111111111');
create temporary table tmp_type as
select public.upsert_award_type(jsonb_build_object(
  'club_id', (select club_id from tmp_club),
  'name', '메달리스트',
  'method', 'manual'
)) as tid;

create temporary table tmp_event as
select public.upsert_event(jsonb_build_object(
  'club_id', (select club_id from tmp_club),
  'kind', 'tournament',
  'title', '11월 월례',
  'starts_at', '2025-11-01T09:00:00Z'
)) as eid;

-- TC-DB-AW-01
select lives_ok(
  format(
    $q$select public.confirm_awards(%L::uuid, jsonb_build_array(jsonb_build_object(
      'award_type_id', %L::uuid,
      'user_id', %L::uuid,
      'basis', '{}'::jsonb
    )))$q$,
    (select eid from tmp_event),
    (select tid from tmp_type),
    'b2222222-2222-4222-8222-222222222222'
  ),
  'confirm_awards 1차'
);
select lives_ok(
  format(
    $q$select public.confirm_awards(%L::uuid, jsonb_build_array(jsonb_build_object(
      'award_type_id', %L::uuid,
      'user_id', %L::uuid,
      'basis', '{}'::jsonb
    )))$q$,
    (select eid from tmp_event),
    (select tid from tmp_type),
    'b2222222-2222-4222-8222-222222222222'
  ),
  'confirm_awards 2차 멱등'
);
select is(
  (select count(*)::int from award_grants
   where event_id = (select eid from tmp_event)
     and award_type_id = (select tid from tmp_type)
     and user_id = 'b2222222-2222-4222-8222-222222222222'
     and status = 'granted'),
  1,
  'TC-DB-AW-01 고유 인덱스로 1건'
);

-- TC-DB-AW-02
select test_as_user('b2222222-2222-4222-8222-222222222222');
select throws_ok(
  format(
    $q$insert into award_grants (club_id, award_type_id, event_id, user_id, granted_by)
      values (%L::uuid, %L::uuid, %L::uuid, %L::uuid, %L::uuid)$q$,
    (select club_id from tmp_club),
    (select tid from tmp_type),
    (select eid from tmp_event),
    'b2222222-2222-4222-8222-222222222222',
    'b2222222-2222-4222-8222-222222222222'
  ),
  '42501',
  null,
  'TC-DB-AW-02 회원 직접 insert 거부'
);

select * from finish();
rollback;

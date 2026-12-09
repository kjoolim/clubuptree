-- T-034: submit_jokgu_match 운영진 즉시 확정 · 멱등 · 규칙 거부
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('b0000000-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','a@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('b0000000-0000-4000-8000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','m1@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('b0000000-0000-4000-8000-000000000003','00000000-0000-0000-0000-000000000000','authenticated','authenticated','m2@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('b0000000-0000-4000-8000-000000000004','00000000-0000-0000-0000-000000000000','authenticated','authenticated','m3@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('b0000000-0000-4000-8000-000000000005','00000000-0000-0000-0000-000000000000','authenticated','authenticated','m4@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());

insert into public.profiles(id, nickname) values
 ('b0000000-0000-4000-8000-000000000001','a'),
 ('b0000000-0000-4000-8000-000000000002','m1'),
 ('b0000000-0000-4000-8000-000000000003','m2'),
 ('b0000000-0000-4000-8000-000000000004','m3'),
 ('b0000000-0000-4000-8000-000000000005','m4');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('b0000000-0000-4000-8000-000000000001');
select public.create_club('족구입력','jokgu',null,'KR','event_first',null);
create temporary table tmp_club as select id from clubs where name='족구입력';

set local role postgres;
insert into club_members(club_id,user_id,role,status) values
 ((select id from tmp_club),'b0000000-0000-4000-8000-000000000002','member','active'),
 ((select id from tmp_club),'b0000000-0000-4000-8000-000000000003','member','active'),
 ((select id from tmp_club),'b0000000-0000-4000-8000-000000000004','member','active'),
 ((select id from tmp_club),'b0000000-0000-4000-8000-000000000005','member','active');
update club_settings set jokgu_deuce_cap = 17 where club_id = (select id from tmp_club);

select test_as_user('b0000000-0000-4000-8000-000000000001');
select throws_ok(
  format(
    $q$select public.submit_jokgu_match(jsonb_build_object(
      'club_id', %L::uuid,
      'side1', jsonb_build_array('b0000000-0000-4000-8000-000000000002','b0000000-0000-4000-8000-000000000003'),
      'side2', jsonb_build_array('b0000000-0000-4000-8000-000000000004','b0000000-0000-4000-8000-000000000005'),
      'sets', jsonb_build_array(jsonb_build_object('s1',15,'s2',14))
    ))$q$,
    (select id from tmp_club)
  ),
  'P0001',
  'VALIDATION_FAILED',
  'TC-CORE-JK-02 15:14 거부'
);

create temporary table tmp_id as
select public.submit_jokgu_match(jsonb_build_object(
  'club_id', (select id from tmp_club),
  'side1', jsonb_build_array('b0000000-0000-4000-8000-000000000002','b0000000-0000-4000-8000-000000000003'),
  'side2', jsonb_build_array('b0000000-0000-4000-8000-000000000004','b0000000-0000-4000-8000-000000000005'),
  'sets', jsonb_build_array(
    jsonb_build_object('s1',15,'s2',10),
    jsonb_build_object('s1',15,'s2',12)
  ),
  'idempotency_key', 'c0000000-0000-4000-8000-000000000099'
)) as id;

select is(
  (select status::text from matches where id = (select id from tmp_id)),
  'confirmed',
  'TC-DB-MT-03 운영진 즉시 확정'
);

select is(
  public.submit_jokgu_match(jsonb_build_object(
    'club_id', (select id from tmp_club),
    'side1', jsonb_build_array('b0000000-0000-4000-8000-000000000002','b0000000-0000-4000-8000-000000000003'),
    'side2', jsonb_build_array('b0000000-0000-4000-8000-000000000004','b0000000-0000-4000-8000-000000000005'),
    'sets', jsonb_build_array(
      jsonb_build_object('s1',15,'s2',10),
      jsonb_build_object('s1',15,'s2',12)
    ),
    'idempotency_key', 'c0000000-0000-4000-8000-000000000099'
  )),
  (select id from tmp_id),
  'TC-DB-MT-06 멱등키 동일 반환'
);

select is(
  (select count(*)::int from rating_events where match_id = (select id from tmp_id)),
  4,
  '확정 시 Elo 이벤트 4행'
);

select * from finish();
rollback;

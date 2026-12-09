-- T-038: edit_confirmed_match · void_match · rebuild_ratings (TC-DB-MT-07)
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('b1000000-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','eo@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('b1000000-0000-4000-8000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ea@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('b1000000-0000-4000-8000-000000000003','00000000-0000-0000-0000-000000000000','authenticated','authenticated','eb@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('b1000000-0000-4000-8000-000000000004','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ec@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('b1000000-0000-4000-8000-000000000005','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ed@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());

insert into public.profiles(id, nickname) values
 ('b1000000-0000-4000-8000-000000000001','eo'),
 ('b1000000-0000-4000-8000-000000000002','ea'),
 ('b1000000-0000-4000-8000-000000000003','eb'),
 ('b1000000-0000-4000-8000-000000000004','ec'),
 ('b1000000-0000-4000-8000-000000000005','ed');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('b1000000-0000-4000-8000-000000000001');
select public.create_club('수정클럽','jokgu',null,'KR','event_first',null);
create temporary table tmp_club as select id from clubs where name='수정클럽';

set local role postgres;
insert into club_members(club_id,user_id,role,status) values
 ((select id from tmp_club),'b1000000-0000-4000-8000-000000000002','member','active'),
 ((select id from tmp_club),'b1000000-0000-4000-8000-000000000003','member','active'),
 ((select id from tmp_club),'b1000000-0000-4000-8000-000000000004','member','active'),
 ((select id from tmp_club),'b1000000-0000-4000-8000-000000000005','member','active');
update club_settings set jokgu_deuce_cap = 17 where club_id = (select id from tmp_club);

select test_as_user('b1000000-0000-4000-8000-000000000001');
create temporary table tmp_m as
select public.submit_jokgu_match(jsonb_build_object(
  'club_id', (select id from tmp_club),
  'side1', jsonb_build_array('b1000000-0000-4000-8000-000000000002','b1000000-0000-4000-8000-000000000003'),
  'side2', jsonb_build_array('b1000000-0000-4000-8000-000000000004','b1000000-0000-4000-8000-000000000005'),
  'sets', jsonb_build_array(
    jsonb_build_object('s1',15,'s2',10),
    jsonb_build_object('s1',15,'s2',8)
  )
)) as id;

select is(
  (select status::text from matches where id = (select id from tmp_m)),
  'confirmed',
  '확정 상태'
);

-- 세트 뒤집기 → side2 승리
select lives_ok(
  format(
    $q$select public.edit_confirmed_match(
      %L::uuid,
      jsonb_build_object('sets', jsonb_build_array(
        jsonb_build_object('s1',10,'s2',15),
        jsonb_build_object('s1',8,'s2',15)
      )),
      '스코어 오타 수정'
    )$q$,
    (select id from tmp_m)
  ),
  'edit_confirmed_match'
);

select is(
  (select result::int from match_participants
   where match_id = (select id from tmp_m)
     and user_id = 'b1000000-0000-4000-8000-000000000004'),
  1,
  '수정 후 side2 승리'
);

select ok(
  exists (
    select 1 from audit_logs
    where club_id = (select id from tmp_club)
      and action = 'match.edit_confirmed'
  ),
  '감사 로그 남김'
);

-- void → 레이팅 재계산 후 해당 경기 이벤트 제거
select lives_ok(
  format(
    $q$select public.void_match(%L::uuid, '잘못 입력')$q$,
    (select id from tmp_m)
  ),
  'void_match'
);

select is(
  (select count(*)::int from rating_events where club_id = (select id from tmp_club)),
  0,
  'void 후 rating_events 없음 (rebuild)'
);

select * from finish();
rollback;

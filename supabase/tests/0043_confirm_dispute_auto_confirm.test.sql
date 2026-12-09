-- T-035: TC-DB-MT-01 · 02 · 04 · 05 (+ hours=0, 명부)
begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('d0000000-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','owner@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('d0000000-0000-4000-8000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','s1a@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('d0000000-0000-4000-8000-000000000003','00000000-0000-0000-0000-000000000000','authenticated','authenticated','s1b@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('d0000000-0000-4000-8000-000000000004','00000000-0000-0000-0000-000000000000','authenticated','authenticated','s2a@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('d0000000-0000-4000-8000-000000000005','00000000-0000-0000-0000-000000000000','authenticated','authenticated','s2b@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('d0000000-0000-4000-8000-000000000099','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ph@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());

insert into public.profiles(id, nickname) values
 ('d0000000-0000-4000-8000-000000000001','owner'),
 ('d0000000-0000-4000-8000-000000000002','s1a'),
 ('d0000000-0000-4000-8000-000000000003','s1b'),
 ('d0000000-0000-4000-8000-000000000004','s2a'),
 ('d0000000-0000-4000-8000-000000000005','s2b');

insert into public.profiles(id, nickname, is_placeholder) values
 ('d0000000-0000-4000-8000-000000000099','명부자리', true);
create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('d0000000-0000-4000-8000-000000000001');
select public.create_club('확인이의','jokgu',null,'KR','event_first',null);
create temporary table tmp_club as select id from clubs where name='확인이의';

set local role postgres;
insert into club_members(club_id,user_id,role,status) values
 ((select id from tmp_club),'d0000000-0000-4000-8000-000000000002','member','active'),
 ((select id from tmp_club),'d0000000-0000-4000-8000-000000000003','member','active'),
 ((select id from tmp_club),'d0000000-0000-4000-8000-000000000004','member','active'),
 ((select id from tmp_club),'d0000000-0000-4000-8000-000000000005','member','active');
update club_settings
  set jokgu_deuce_cap = 17, auto_confirm_hours = 48
  where club_id = (select id from tmp_club);

-- 회원(s1a)이 입력
select test_as_user('d0000000-0000-4000-8000-000000000002');
create temporary table tmp_m1 as
select public.submit_jokgu_match(jsonb_build_object(
  'club_id', (select id from tmp_club),
  'side1', jsonb_build_array('d0000000-0000-4000-8000-000000000002','d0000000-0000-4000-8000-000000000003'),
  'side2', jsonb_build_array('d0000000-0000-4000-8000-000000000004','d0000000-0000-4000-8000-000000000005'),
  'sets', jsonb_build_array(
    jsonb_build_object('s1',15,'s2',10),
    jsonb_build_object('s1',15,'s2',12)
  )
)) as id;

select is(
  (select status::text from matches where id = (select id from tmp_m1)),
  'pending',
  '회원 입력은 pending'
);

-- TC-DB-MT-02: 같은 팀(s1b) 확인 → FORBIDDEN, 상태 유지
select test_as_user('d0000000-0000-4000-8000-000000000003');
select throws_ok(
  format($q$select public.confirm_match(%L::uuid)$q$, (select id from tmp_m1)),
  'P0001',
  'FORBIDDEN',
  'TC-DB-MT-02 같은 팀 확인 거부'
);

select is(
  (select status::text from matches where id = (select id from tmp_m1)),
  'pending',
  'TC-DB-MT-02 상태 pending 유지'
);

-- TC-DB-MT-01: 상대팀(s2a) 확인
select test_as_user('d0000000-0000-4000-8000-000000000004');
select is(
  (public.confirm_match((select id from tmp_m1))->>'status'),
  'confirmed',
  'TC-DB-MT-01 상대팀 확인 → confirmed'
);

select is(
  (select count(*)::int from rating_events where match_id = (select id from tmp_m1)),
  4,
  'TC-DB-MT-01 rating_events 4행(4인제)'
);

select ok(
  (select count(*)::int from player_ratings where club_id = (select id from tmp_club) and metric = 'elo') = 4,
  'TC-DB-MT-01 player_ratings 갱신'
);

-- TC-DB-MT-04: auto_confirm + hours=0
select test_as_user('d0000000-0000-4000-8000-000000000002');
create temporary table tmp_m2 as
select public.submit_jokgu_match(jsonb_build_object(
  'club_id', (select id from tmp_club),
  'side1', jsonb_build_array('d0000000-0000-4000-8000-000000000002','d0000000-0000-4000-8000-000000000003'),
  'side2', jsonb_build_array('d0000000-0000-4000-8000-000000000004','d0000000-0000-4000-8000-000000000005'),
  'sets', jsonb_build_array(
    jsonb_build_object('s1',15,'s2',8),
    jsonb_build_object('s1',15,'s2',9)
  )
)) as id;

set local role postgres;
update matches set auto_confirm_at = now() - interval '1 hour' where id = (select id from tmp_m2);
select ok(
  public.auto_confirm_matches() >= 1,
  'TC-DB-MT-04 경과 경기 자동 확정'
);
select is(
  (select status::text from matches where id = (select id from tmp_m2)),
  'confirmed',
  'TC-DB-MT-04 status confirmed'
);

update club_settings set auto_confirm_hours = 0 where club_id = (select id from tmp_club);
select test_as_user('d0000000-0000-4000-8000-000000000002');
create temporary table tmp_m3 as
select public.submit_jokgu_match(jsonb_build_object(
  'club_id', (select id from tmp_club),
  'side1', jsonb_build_array('d0000000-0000-4000-8000-000000000002','d0000000-0000-4000-8000-000000000003'),
  'side2', jsonb_build_array('d0000000-0000-4000-8000-000000000004','d0000000-0000-4000-8000-000000000005'),
  'sets', jsonb_build_array(
    jsonb_build_object('s1',15,'s2',7),
    jsonb_build_object('s1',15,'s2',6)
  )
)) as id;

select is(
  (select auto_confirm_at is null from matches where id = (select id from tmp_m3)),
  true,
  'TC-DB-MT-04 hours=0이면 auto_confirm_at null'
);

set local role postgres;
select public.auto_confirm_matches();
select is(
  (select status::text from matches where id = (select id from tmp_m3)),
  'pending',
  'TC-DB-MT-04 hours=0이면 pending 유지'
);

-- TC-DB-MT-05: dispute → upheld
update club_settings set auto_confirm_hours = 48 where club_id = (select id from tmp_club);
select test_as_user('d0000000-0000-4000-8000-000000000002');
create temporary table tmp_m4 as
select public.submit_jokgu_match(jsonb_build_object(
  'club_id', (select id from tmp_club),
  'side1', jsonb_build_array('d0000000-0000-4000-8000-000000000002','d0000000-0000-4000-8000-000000000003'),
  'side2', jsonb_build_array('d0000000-0000-4000-8000-000000000004','d0000000-0000-4000-8000-000000000005'),
  'sets', jsonb_build_array(
    jsonb_build_object('s1',15,'s2',5),
    jsonb_build_object('s1',15,'s2',4)
  )
)) as id;

select test_as_user('d0000000-0000-4000-8000-000000000004');
create temporary table tmp_d as
select public.dispute_match((select id from tmp_m4), '점수 틀림') as id;

select is(
  (select status::text from matches where id = (select id from tmp_m4)),
  'disputed',
  'TC-DB-MT-05 dispute → disputed'
);

select test_as_user('d0000000-0000-4000-8000-000000000001');
select is(
  (public.resolve_dispute((select id from tmp_d), 'upheld')->>'status'),
  'confirmed',
  'TC-DB-MT-05 upheld → confirmed'
);

-- corrected / voided 추가 경기
select test_as_user('d0000000-0000-4000-8000-000000000002');
create temporary table tmp_m5 as
select public.submit_jokgu_match(jsonb_build_object(
  'club_id', (select id from tmp_club),
  'side1', jsonb_build_array('d0000000-0000-4000-8000-000000000002','d0000000-0000-4000-8000-000000000003'),
  'side2', jsonb_build_array('d0000000-0000-4000-8000-000000000004','d0000000-0000-4000-8000-000000000005'),
  'sets', jsonb_build_array(
    jsonb_build_object('s1',15,'s2',3),
    jsonb_build_object('s1',15,'s2',2)
  )
)) as id;
select test_as_user('d0000000-0000-4000-8000-000000000005');
create temporary table tmp_d2 as
select public.dispute_match((select id from tmp_m5), '세트 오류') as id;
select test_as_user('d0000000-0000-4000-8000-000000000001');
select is(
  (public.resolve_dispute(
    (select id from tmp_d2),
    'corrected',
    jsonb_build_object('sets', jsonb_build_array(
      jsonb_build_object('s1',10,'s2',15),
      jsonb_build_object('s1',11,'s2',15)
    ))
  )->>'status'),
  'confirmed',
  'TC-DB-MT-05 corrected → confirmed'
);
select is(
  (select side2 from jokgu_sets where match_id = (select id from tmp_m5) and set_no = 1),
  15,
  'TC-DB-MT-05 corrected 세트 반영'
);

select test_as_user('d0000000-0000-4000-8000-000000000002');
create temporary table tmp_m6 as
select public.submit_jokgu_match(jsonb_build_object(
  'club_id', (select id from tmp_club),
  'side1', jsonb_build_array('d0000000-0000-4000-8000-000000000002','d0000000-0000-4000-8000-000000000003'),
  'side2', jsonb_build_array('d0000000-0000-4000-8000-000000000004','d0000000-0000-4000-8000-000000000005'),
  'sets', jsonb_build_array(
    jsonb_build_object('s1',15,'s2',1),
    jsonb_build_object('s1',15,'s2',0)
  )
)) as id;
select test_as_user('d0000000-0000-4000-8000-000000000004');
create temporary table tmp_d3 as
select public.dispute_match((select id from tmp_m6), '무효') as id;
select test_as_user('d0000000-0000-4000-8000-000000000001');
select is(
  (public.resolve_dispute((select id from tmp_d3), 'voided')->>'status'),
  'void',
  'TC-DB-MT-05 voided → void'
);

-- TC-DB-RS-06: 명부 포함 경기 — 비운영진 입력 시 auto_confirm 불가
set local role postgres;
update club_settings set auto_confirm_hours = 48 where club_id = (select id from tmp_club);
insert into club_members(club_id,user_id,role,status) values
 ((select id from tmp_club),'d0000000-0000-4000-8000-000000000099','member','active')
on conflict do nothing;
select test_as_user('d0000000-0000-4000-8000-000000000002');
create temporary table tmp_rs06 as
select public.submit_jokgu_match(jsonb_build_object(
  'club_id', (select id from tmp_club),
  'side1', jsonb_build_array('d0000000-0000-4000-8000-000000000002','d0000000-0000-4000-8000-000000000099'),
  'side2', jsonb_build_array('d0000000-0000-4000-8000-000000000004','d0000000-0000-4000-8000-000000000005'),
  'sets', jsonb_build_array(
    jsonb_build_object('s1',15,'s2',3),
    jsonb_build_object('s1',15,'s2',2)
  )
)) as id;

select is(
  (select auto_confirm_at is null from matches where id = (select id from tmp_rs06)),
  true,
  'TC-DB-RS-06 명부 포함 → auto_confirm_at null'
);

set local role postgres;
update matches set auto_confirm_at = now() - interval '1 hour' where id = (select id from tmp_rs06);
select public.auto_confirm_matches();
select is(
  (select status::text from matches where id = (select id from tmp_rs06)),
  'pending',
  'TC-DB-RS-06 시간 경과 후에도 pending 유지'
);

select * from finish();
rollback;

-- T-041: submit_golf_round · handicap · TC-DB-MT-11
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('e0000000-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','go@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('e0000000-0000-4000-8000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','g1@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('e0000000-0000-4000-8000-000000000003','00000000-0000-0000-0000-000000000000','authenticated','authenticated','g2@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('e0000000-0000-4000-8000-000000000099','00000000-0000-0000-0000-000000000000','authenticated','authenticated','gph@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());

insert into public.profiles(id, nickname) values
 ('e0000000-0000-4000-8000-000000000001','admin'),
 ('e0000000-0000-4000-8000-000000000002','golfer'),
 ('e0000000-0000-4000-8000-000000000003','mate');

insert into public.profiles(id, nickname, is_placeholder) values
 ('e0000000-0000-4000-8000-000000000099','명부', true);

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('e0000000-0000-4000-8000-000000000001');
select public.create_club('골프핸디','golf',null,'KR','event_first',null);
create temporary table tmp_club as select id from clubs where name='골프핸디';

set local role postgres;
insert into club_members(club_id,user_id,role,status) values
 ((select id from tmp_club),'e0000000-0000-4000-8000-000000000002','member','active'),
 ((select id from tmp_club),'e0000000-0000-4000-8000-000000000003','member','active'),
 ((select id from tmp_club),'e0000000-0000-4000-8000-000000000099','member','active');
update club_settings set auto_confirm_hours = 48 where club_id = (select id from tmp_club);

-- helper는 postgres로 생성 (authenticated는 public 스키마 생성 불가)
create or replace function test_golf_submit(p_gross int, p_kind text default 'screen', p_key uuid default null) returns uuid
language plpgsql as $$
declare v_id uuid;
begin
  v_id := public.submit_golf_round(jsonb_build_object(
    'club_id', (select id from tmp_club),
    'round_kind', p_kind,
    'course_name', 'Test CC',
    'holes', 18,
    'par', 72,
    'played_at', now(),
    'scores', jsonb_build_array(
      jsonb_build_object(
        'user_id', 'e0000000-0000-4000-8000-000000000002',
        'gross', 72 + p_gross
      )
    ),
    'idempotency_key', p_key
  ));
  return v_id;
end; $$;

select test_as_user('e0000000-0000-4000-8000-000000000001');

create temporary table tmp_m1 as select test_golf_submit(16) as id;

select is(
  (select status::text from matches where id = (select id from tmp_m1)),
  'confirmed',
  'TC-DB-MT-03 운영진 골프 즉시 확정'
);

select test_golf_submit(20);
create temporary table tmp_m3 as select test_golf_submit(18) as id;

select ok(
  (select count(*)::int from rating_events
   where match_id = (select id from tmp_m3)
     and metric = 'handicap_screen'
     and user_id = 'e0000000-0000-4000-8000-000000000002') >= 1,
  '골프 handicap_screen rating_events'
);

select is(
  (select value::numeric from player_ratings
   where club_id = (select id from tmp_club)
     and user_id = 'e0000000-0000-4000-8000-000000000002'
     and metric = 'handicap_screen'),
  14.0::numeric,
  '3라운드 screen 핸디 14.0'
);

-- TC-DB-MT-11: 스크린·필드 분리 (필드 3라운드)
select test_golf_submit(10, 'field');
select test_golf_submit(12, 'field');
select test_golf_submit(14, 'field');

select is(
  (select value::numeric from player_ratings
   where club_id = (select id from tmp_club)
     and user_id = 'e0000000-0000-4000-8000-000000000002'
     and metric = 'handicap_field'),
  8.0::numeric,
  'TC-DB-MT-11 필드 핸디만 별도'
);

select ok(
  (select value::numeric from player_ratings
   where club_id = (select id from tmp_club)
     and user_id = 'e0000000-0000-4000-8000-000000000002'
     and metric = 'handicap_screen') = 14.0::numeric,
  'TC-DB-MT-11 스크린 핸디 유지'
);

create temporary table tmp_idem as
select public.submit_golf_round(jsonb_build_object(
  'club_id', (select id from tmp_club),
  'round_kind', 'screen',
  'course_name', 'Idem',
  'holes', 18,
  'par', 72,
  'scores', jsonb_build_array(jsonb_build_object(
    'user_id', 'e0000000-0000-4000-8000-000000000002',
    'gross', 90
  )),
  'idempotency_key', 'f0000000-0000-4000-8000-000000000099'
)) as id;

select is(
  public.submit_golf_round(jsonb_build_object(
    'club_id', (select id from tmp_club),
    'round_kind', 'screen',
    'course_name', 'Idem',
    'holes', 18,
    'par', 72,
    'scores', jsonb_build_array(jsonb_build_object(
      'user_id', 'e0000000-0000-4000-8000-000000000002',
      'gross', 90
    )),
    'idempotency_key', 'f0000000-0000-4000-8000-000000000099'
  )),
  (select id from tmp_idem),
  'TC-DB-MT-06 골프 멱등키'
);

select test_as_user('e0000000-0000-4000-8000-000000000002');
create temporary table tmp_pending as
select public.submit_golf_round(jsonb_build_object(
  'club_id', (select id from tmp_club),
  'round_kind', 'screen',
  'course_name', 'Pending',
  'holes', 18,
  'par', 72,
  'scores', jsonb_build_array(
    jsonb_build_object('user_id', 'e0000000-0000-4000-8000-000000000002', 'gross', 88),
    jsonb_build_object('user_id', 'e0000000-0000-4000-8000-000000000003', 'gross', 90)
  )
)) as id;

select is(
  (select status::text from matches where id = (select id from tmp_pending)),
  'pending',
  '회원+동반자 입력은 pending'
);

-- placeholder → auto_confirm_at null
create temporary table tmp_ph as
select public.submit_golf_round(jsonb_build_object(
  'club_id', (select id from tmp_club),
  'round_kind', 'screen',
  'course_name', 'PH',
  'holes', 18,
  'par', 72,
  'scores', jsonb_build_array(
    jsonb_build_object('user_id', 'e0000000-0000-4000-8000-000000000002', 'gross', 85),
    jsonb_build_object('user_id', 'e0000000-0000-4000-8000-000000000099', 'gross', 90)
  )
)) as id;

select test_as_user('e0000000-0000-4000-8000-000000000002');
select is(
  (select auto_confirm_at is null from matches where id = (select id from tmp_ph)),
  true,
  '명부 포함 시 auto_confirm_at null'
);

select * from finish();
rollback;

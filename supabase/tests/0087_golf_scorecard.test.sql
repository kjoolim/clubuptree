-- T-048a: hole_pars · hole_scores 검증 · edit_golf_scores 권한
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

select ok(public.golf_hole_pars_ok(9, 36, array[4,4,3,5,4,4,3,4,5]), 'hole_pars 합=par');
select ok(not public.golf_hole_pars_ok(9, 36, array[4,4,3,5,4,4,3,4,4]), 'hole_pars 합 불일치');
select ok(not public.golf_hole_pars_ok(9, 36, array[4,4,3,5,4,4,3,4,6]), 'hole_pars 6 거부');
select ok(public.golf_hole_pars_ok(9, 36, null), 'hole_pars null 허용');
select ok(public.golf_hole_scores_ok(9, 36, array[4,4,4,4,4,4,4,4,4]), 'hole_scores 합=gross');
select ok(not public.golf_hole_scores_ok(9, 36, array[4,4,4,4,4,4,4,4,5]), 'hole_scores 합 불일치');
select ok(not public.golf_hole_scores_ok(9, 36, array[0,4,4,4,4,4,4,4,4]), 'hole_scores 0 거부');
select ok(not public.golf_hole_scores_ok(9, 51, array[16,5,5,5,5,5,5,5,5]), 'hole_scores 16 거부');
select has_column('public', 'golf_venue_courses', 'hole_pars', 'hole_pars 열');
select ok(
  has_function_privilege('authenticated', 'public.edit_golf_scores(uuid,jsonb,text)', 'EXECUTE'),
  'authenticated edit_golf_scores'
);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('e0870000-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','sc-a@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('e0870000-0000-4000-8000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','sc-m@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('e0870000-0000-4000-8000-000000000003','00000000-0000-0000-0000-000000000000','authenticated','authenticated','sc-x@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());

insert into public.profiles(id, nickname) values
 ('e0870000-0000-4000-8000-000000000001','admin'),
 ('e0870000-0000-4000-8000-000000000002','golfer'),
 ('e0870000-0000-4000-8000-000000000003','outsider');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('e0870000-0000-4000-8000-000000000001');
select public.create_club('스코어카드','golf',null,'KR','event_first',null);
create temporary table tmp_club as select id from clubs where name='스코어카드';

set local role postgres;
insert into club_members(club_id,user_id,role,status) values
 ((select id from tmp_club),'e0870000-0000-4000-8000-000000000002','member','active'),
 ((select id from tmp_club),'e0870000-0000-4000-8000-000000000003','member','active');
update club_settings set auto_confirm_hours = 48 where club_id = (select id from tmp_club);

-- 홀별 합≠gross → VALIDATION_FAILED
select test_as_user('e0870000-0000-4000-8000-000000000002');
select throws_ok(
  $$select public.submit_golf_round(jsonb_build_object(
    'club_id', (select id from tmp_club),
    'round_kind', 'screen',
    'course_name', 'SC CC',
    'holes', 9,
    'par', 36,
    'scores', jsonb_build_array(jsonb_build_object(
      'user_id', 'e0870000-0000-4000-8000-000000000002',
      'gross', 40,
      'hole_scores', jsonb_build_array(4,4,4,4,4,4,4,4,4)
    )),
    'idempotency_key', 'e0870000-0000-4000-8000-0000000000a1'
  ))$$,
  'P0001',
  'VALIDATION_FAILED',
  'hole_scores 합≠gross 거부'
);

-- 정상 홀별 제출 (회원 → pending)
select lives_ok(
  $$select public.submit_golf_round(jsonb_build_object(
    'club_id', (select id from tmp_club),
    'round_kind', 'screen',
    'course_name', 'SC CC',
    'holes', 9,
    'par', 36,
    'scores', jsonb_build_array(jsonb_build_object(
      'user_id', 'e0870000-0000-4000-8000-000000000002',
      'gross', 36,
      'hole_scores', jsonb_build_array(4,4,4,4,4,4,4,4,4)
    )),
    'idempotency_key', 'e0870000-0000-4000-8000-0000000000a2'
  ))$$,
  'hole_scores 정상 제출'
);

create temporary table tmp_m as
  select id from matches
  where club_id = (select id from tmp_club)
  order by created_at desc limit 1;

select is(
  (select status::text from matches where id = (select id from tmp_m)),
  'pending',
  '회원 제출 pending'
);

select is(
  (select hole_scores from golf_scores where match_id = (select id from tmp_m)),
  array[4,4,4,4,4,4,4,4,4]::int[],
  'hole_scores 저장'
);

-- 비참가자 수정 거부
select test_as_user('e0870000-0000-4000-8000-000000000003');
select throws_ok(
  format(
    $q$select public.edit_golf_scores(%L::uuid, jsonb_build_array(jsonb_build_object(
      'user_id', 'e0870000-0000-4000-8000-000000000002',
      'gross', 37,
      'hole_scores', jsonb_build_array(5,4,4,4,4,4,4,4,4)
    )), null)$q$,
    (select id from tmp_m)
  ),
  'P0001',
  'FORBIDDEN',
  '비참가자 edit 거부'
);

-- 입력자 확정 전 수정 허용
select test_as_user('e0870000-0000-4000-8000-000000000002');
select lives_ok(
  format(
    $q$select public.edit_golf_scores(%L::uuid, jsonb_build_array(jsonb_build_object(
      'user_id', 'e0870000-0000-4000-8000-000000000002',
      'gross', 37,
      'hole_scores', jsonb_build_array(5,4,4,4,4,4,4,4,4)
    )), null)$q$,
    (select id from tmp_m)
  ),
  '입력자 pending edit 허용'
);

select is(
  (select gross from golf_scores where match_id = (select id from tmp_m)),
  37,
  'edit 후 gross 반영'
);

select * from finish();
rollback;

-- CLU-181: submit_bulk_scorecard · override p_par
begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

select has_function('public', 'submit_bulk_scorecard', array['uuid', 'jsonb']);
select has_column('public', 'club_course_overrides', 'par', 'override par 열');
select ok(
  has_function_privilege('authenticated', 'public.submit_bulk_scorecard(uuid,jsonb)', 'EXECUTE'),
  'authenticated submit_bulk_scorecard'
);
select ok(
  has_function_privilege('authenticated', 'public.upsert_club_course_override(uuid,uuid,int[],int[],int)', 'EXECUTE'),
  'authenticated upsert … p_par'
);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('e1060000-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','bs-a@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('e1060000-0000-4000-8000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','bs-m@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('e1060000-0000-4000-8000-000000000003','00000000-0000-0000-0000-000000000000','authenticated','authenticated','bs-b@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('e1060000-0000-4000-8000-000000000004','00000000-0000-0000-0000-000000000000','authenticated','authenticated','bs-x@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());

insert into public.profiles(id, nickname) values
 ('e1060000-0000-4000-8000-000000000001','adminA'),
 ('e1060000-0000-4000-8000-000000000002','memberA'),
 ('e1060000-0000-4000-8000-000000000003','adminB'),
 ('e1060000-0000-4000-8000-000000000004','outsider');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('e1060000-0000-4000-8000-000000000001');
select public.create_club('벌크A','golf',null,'KR','event_first',null);
select test_as_user('e1060000-0000-4000-8000-000000000003');
select public.create_club('벌크B','golf',null,'KR','event_first',null);
reset role;

create temporary table tmp_c as
select
  (select id from clubs where name='벌크A') as club_a,
  (select id from clubs where name='벌크B') as club_b;
grant select on tmp_c to authenticated;

set local role postgres;
insert into club_members(club_id,user_id,role,status) values
 ((select club_a from tmp_c),'e1060000-0000-4000-8000-000000000002','member','active');
update club_settings set auto_confirm_hours = 48 where club_id in (select club_a from tmp_c);

insert into golf_venues (id, source, source_key, kind, name, sido, sigungu, holes_total, ownership, verified) values
 ('a1060000-0000-4000-8000-000000000001','mcst','36:벌크테스트','field','벌크CC','세종',null,9,'대중제',true);
insert into golf_venue_courses (
  id, venue_id, name, holes, par, hole_pars, hole_handicaps, sort,
  verified, hole_source, hole_confidence
) values
 ('b1060000-0000-4000-8000-000000000001','a1060000-0000-4000-8000-000000000001','세종',9,36,
  array[4,5,3,4,5,4,4,3,4], array[17,1,5,7,3,9,13,15,11], 0, true,
  'golfpass:2026-12-15', 'cross_checked');

-- 일정 + going RSVP
insert into events (id, club_id, kind, title, starts_at, created_by) values (
  'c1060000-0000-4000-8000-000000000001',
  (select club_a from tmp_c),
  'tournament',
  '월례회',
  now() + interval '1 day',
  'e1060000-0000-4000-8000-000000000001'
);
insert into event_rsvps (event_id, user_id, status) values
 ('c1060000-0000-4000-8000-000000000001','e1060000-0000-4000-8000-000000000002','going');

-- ── override: p_par로 마스터 par와 다른 합 허용 ─────────────
select test_as_user('e1060000-0000-4000-8000-000000000001');
select throws_ok(
  $$select public.upsert_club_course_override(
    (select club_a from tmp_c),
    'b1060000-0000-4000-8000-000000000001',
    array[4,4,4,4,4,4,4,4,5],
    null
  )$$,
  'P0001', 'VALIDATION_FAILED', 'p_par 없으면 합≠마스터 par 거부'
);

select lives_ok(
  $$select public.upsert_club_course_override(
    (select club_a from tmp_c),
    'b1060000-0000-4000-8000-000000000001',
    array[4,4,4,4,4,4,4,4,5],
    null,
    37
  )$$,
  'p_par=37이면 마스터 36과 달라도 허용'
);

select is(
  (select par from public.get_course_holes(
    'b1060000-0000-4000-8000-000000000001',
    (select club_a from tmp_c)
  )),
  37,
  'get_course_holes가 override par 반환'
);

select is(
  (select payload->>'par' from golf_course_suggestions
    where venue_id = 'a1060000-0000-4000-8000-000000000001'
      and kind = 'hole_pars' and status = 'pending'
    order by created_at desc limit 1),
  '37',
  '제안 payload에 par 포함'
);

-- ── submit_bulk_scorecard 권한·격리 ─────────────────────────
select test_as_user('e1060000-0000-4000-8000-000000000002');
select throws_ok(
  $$select public.submit_bulk_scorecard(
    'c1060000-0000-4000-8000-000000000001',
    jsonb_build_object(
      'round_kind','screen','course_name','스크린','holes',18,'par',72,
      'rows', jsonb_build_array(jsonb_build_object(
        'user_id','e1060000-0000-4000-8000-000000000002','gross',85
      ))
    )
  )$$,
  'P0001', 'FORBIDDEN', '일반 회원 거부'
);

select test_as_user('e1060000-0000-4000-8000-000000000003');
select throws_ok(
  $$select public.submit_bulk_scorecard(
    'c1060000-0000-4000-8000-000000000001',
    jsonb_build_object(
      'round_kind','screen','course_name','스크린','holes',18,'par',72,
      'rows', jsonb_build_array(jsonb_build_object(
        'user_id','e1060000-0000-4000-8000-000000000002','gross',85
      ))
    )
  )$$,
  'P0001', 'FORBIDDEN', '다른 클럽 운영진 거부'
);

select test_as_user('e1060000-0000-4000-8000-000000000001');
select throws_ok(
  $$select public.submit_bulk_scorecard(
    'c1060000-0000-4000-8000-000000000001',
    jsonb_build_object(
      'round_kind','screen','course_name','스크린','holes',18,'par',72,
      'rows', jsonb_build_array(jsonb_build_object(
        'user_id','e1060000-0000-4000-8000-000000000004','gross',85
      ))
    )
  )$$,
  'P0001', 'VALIDATION_FAILED', 'going 아닌 유저 거부'
);

select lives_ok(
  $$select public.submit_bulk_scorecard(
    'c1060000-0000-4000-8000-000000000001',
    jsonb_build_object(
      'round_kind','screen','course_name','스크린A','holes',18,'par',72,
      'rows', jsonb_build_array(jsonb_build_object(
        'user_id','e1060000-0000-4000-8000-000000000002','gross',85,
        'hole_scores', null
      ))
    )
  )$$,
  '운영진 신규 일괄 저장'
);

select is(
  (select gs.gross from golf_scores gs
    join matches m on m.id = gs.match_id
   where m.event_id = 'c1060000-0000-4000-8000-000000000001'
     and gs.user_id = 'e1060000-0000-4000-8000-000000000002'),
  85,
  '저장 후 gross=85'
);

select throws_ok(
  $$select public.submit_bulk_scorecard(
    'c1060000-0000-4000-8000-000000000001',
    jsonb_build_object(
      'round_kind','screen','course_name','스크린A','holes',18,'par',72,
      'overwrite', false,
      'rows', jsonb_build_array(jsonb_build_object(
        'user_id','e1060000-0000-4000-8000-000000000002','gross',90
      ))
    )
  )$$,
  'P0001', 'NEED_OVERWRITE', '덮어쓰기 없이 재업로드 거부'
);

select lives_ok(
  $$select public.submit_bulk_scorecard(
    'c1060000-0000-4000-8000-000000000001',
    jsonb_build_object(
      'round_kind','screen','course_name','스크린A','holes',18,'par',72,
      'overwrite', true,
      'rows', jsonb_build_array(jsonb_build_object(
        'user_id','e1060000-0000-4000-8000-000000000002','gross',90
      ))
    )
  )$$,
  'overwrite=true 재업로드'
);

select is(
  (select gs.gross from golf_scores gs
    join matches m on m.id = gs.match_id
   where m.event_id = 'c1060000-0000-4000-8000-000000000001'
     and gs.user_id = 'e1060000-0000-4000-8000-000000000002'
     and m.status = 'confirmed'),
  90,
  '덮어쓰기 후 gross=90'
);

-- 홀 타수 범위
select throws_ok(
  $$select public.submit_bulk_scorecard(
    'c1060000-0000-4000-8000-000000000001',
    jsonb_build_object(
      'round_kind','screen','course_name','스크린A','holes',9,'par',36,
      'overwrite', true,
      'rows', jsonb_build_array(jsonb_build_object(
        'user_id','e1060000-0000-4000-8000-000000000002',
        'gross', 48,
        'hole_scores', to_jsonb(array[4,4,4,4,4,4,4,4,16])
      ))
    )
  )$$,
  'P0001', 'VALIDATION_FAILED', '홀 타수 16 거부'
);

select * from finish();
rollback;

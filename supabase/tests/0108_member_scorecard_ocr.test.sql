-- CLU-183: 회원 스코어 사진 OCR
begin;
create extension if not exists pgtap with schema extensions;
select plan(22);

select has_table('public', 'member_scorecard_ocr_usage', 'member_scorecard_ocr_usage');
select has_table('public', 'golf_score_entry_logs', 'golf_score_entry_logs');
select has_column(
  'public', 'club_settings', 'member_scorecard_ocr_enabled',
  'club_settings.member_scorecard_ocr_enabled'
);
select has_function('public', 'consume_member_scorecard_ocr_quota', array['uuid', 'uuid', 'int']);
select has_function('public', 'list_member_ocr_group', array['uuid']);
select ok(
  has_function_privilege(
    'authenticated',
    'public.consume_member_scorecard_ocr_quota(uuid,uuid,int)',
    'EXECUTE'
  ),
  'authenticated consume_member_scorecard_ocr_quota'
);
select ok(
  not has_table_privilege('authenticated', 'public.member_scorecard_ocr_usage', 'SELECT'),
  'usage 테이블 직접 SELECT 불가'
);
select ok(
  has_table_privilege('authenticated', 'public.golf_score_entry_logs', 'SELECT'),
  '로그 테이블 SELECT 가능'
);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('e1080000-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ocr8-a@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('e1080000-0000-4000-8000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ocr8-m@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('e1080000-0000-4000-8000-000000000003','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ocr8-o@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('e1080000-0000-4000-8000-000000000004','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ocr8-x@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());

insert into public.profiles(id, nickname) values
 ('e1080000-0000-4000-8000-000000000001','admin8'),
 ('e1080000-0000-4000-8000-000000000002','member8'),
 ('e1080000-0000-4000-8000-000000000003','other8'),
 ('e1080000-0000-4000-8000-000000000004','out8');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('e1080000-0000-4000-8000-000000000001');
select public.create_club('OCR8클럽','golf',null,'KR','event_first',null);
reset role;

create temporary table tmp_c as select id as club_id from clubs where name='OCR8클럽';
grant select on tmp_c to authenticated;

set local role postgres;
insert into club_members(club_id,user_id,role,status) values
 ((select club_id from tmp_c),'e1080000-0000-4000-8000-000000000002','member','active'),
 ((select club_id from tmp_c),'e1080000-0000-4000-8000-000000000003','member','active'),
 ((select club_id from tmp_c),'e1080000-0000-4000-8000-000000000004','member','active');

insert into public.events (id, club_id, title, starts_at, ends_at, created_by)
values (
  'a1080000-0000-4000-8000-000000000010',
  (select club_id from tmp_c),
  '월례회OCR',
  now() + interval '1 day',
  now() + interval '1 day' + interval '4 hours',
  'e1080000-0000-4000-8000-000000000001'
);

insert into public.event_rsvps (event_id, user_id, status, responded_at)
values
 ('a1080000-0000-4000-8000-000000000010','e1080000-0000-4000-8000-000000000002','going',now()),
 ('a1080000-0000-4000-8000-000000000010','e1080000-0000-4000-8000-000000000003','going',now());
-- user 004는 비참석

insert into public.team_sheets (id, event_id, club_id, kind, mode, team_count, created_by, updated_by)
values (
  'b1080000-0000-4000-8000-000000000020',
  'a1080000-0000-4000-8000-000000000010',
  (select club_id from tmp_c),
  'golf_groups',
  'manual',
  2,
  'e1080000-0000-4000-8000-000000000001',
  'e1080000-0000-4000-8000-000000000001'
);

insert into public.team_slots (sheet_id, user_id, team_no, is_captain) values
 ('b1080000-0000-4000-8000-000000000020','e1080000-0000-4000-8000-000000000002',1,true),
 ('b1080000-0000-4000-8000-000000000020','e1080000-0000-4000-8000-000000000003',2,false);

-- 비참석자 거부
select test_as_user('e1080000-0000-4000-8000-000000000004');
select throws_ok(
  $$select public.consume_member_scorecard_ocr_quota(
    (select club_id from tmp_c),
    'a1080000-0000-4000-8000-000000000010'::uuid,
    3
  )$$,
  'P0001', 'FORBIDDEN', '비참석자 OCR 한도 거부'
);

-- 다른 조: list는 본인만(같은 조에 other 없음)
select test_as_user('e1080000-0000-4000-8000-000000000002');
select is(
  (public.list_member_ocr_group('a1080000-0000-4000-8000-000000000010'::uuid)->'attendees')
    @> '[{"user_id":"e1080000-0000-4000-8000-000000000002"}]'::jsonb
  and not (
    (public.list_member_ocr_group('a1080000-0000-4000-8000-000000000010'::uuid)->'attendees')
      @> '[{"user_id":"e1080000-0000-4000-8000-000000000003"}]'::jsonb
  ),
  true,
  '같은 조만 포함·다른 조 제외'
);

-- 설정 꺼짐 거부
set local role postgres;
update club_settings set member_scorecard_ocr_enabled = false
where club_id = (select club_id from tmp_c);

select test_as_user('e1080000-0000-4000-8000-000000000002');
select throws_ok(
  $$select public.consume_member_scorecard_ocr_quota(
    (select club_id from tmp_c),
    'a1080000-0000-4000-8000-000000000010'::uuid,
    3
  )$$,
  'P0001', 'FORBIDDEN', '설정 꺼짐 OCR 거부'
);

set local role postgres;
update club_settings set member_scorecard_ocr_enabled = true
where club_id = (select club_id from tmp_c);

-- 한도 3회
select test_as_user('e1080000-0000-4000-8000-000000000002');
select is(
  public.consume_member_scorecard_ocr_quota(
    (select club_id from tmp_c),
    'a1080000-0000-4000-8000-000000000010'::uuid,
    3
  ),
  2,
  '1회 후 remaining=2'
);
select is(
  public.consume_member_scorecard_ocr_quota(
    (select club_id from tmp_c),
    'a1080000-0000-4000-8000-000000000010'::uuid,
    3
  ),
  1,
  '2회 후 remaining=1'
);
select is(
  public.consume_member_scorecard_ocr_quota(
    (select club_id from tmp_c),
    'a1080000-0000-4000-8000-000000000010'::uuid,
    3
  ),
  0,
  '3회 후 remaining=0'
);
select throws_ok(
  $$select public.consume_member_scorecard_ocr_quota(
    (select club_id from tmp_c),
    'a1080000-0000-4000-8000-000000000010'::uuid,
    3
  )$$,
  'P0001', 'RATE_LIMITED', '1인 3회 초과'
);

-- 클럽 합산 60: 다른 회원으로 빠르게 한도 검증(리밋을 1로 두고 club sum 시뮬레이션은 count 직접)
set local role postgres;
insert into member_scorecard_ocr_usage (club_id, user_id, usage_date, count)
values (
  (select club_id from tmp_c),
  'e1080000-0000-4000-8000-000000000003',
  (timezone('utc', now()))::date,
  60
);

select test_as_user('e1080000-0000-4000-8000-000000000003');
select throws_ok(
  $$select public.consume_member_scorecard_ocr_quota(
    (select club_id from tmp_c),
    'a1080000-0000-4000-8000-000000000010'::uuid,
    3
  )$$,
  'P0001', 'RATE_LIMITED', '클럽 합산 60 초과'
);

-- 로그·알림: 미니 매치 + edit_golf_scores
set local role postgres;
insert into public.matches (
  id, club_id, sport, event_id, played_at, status, entered_by, entered_as_admin
) values (
  'c1080000-0000-4000-8000-000000000030',
  (select club_id from tmp_c),
  'golf',
  'a1080000-0000-4000-8000-000000000010',
  now(),
  'pending',
  'e1080000-0000-4000-8000-000000000002',
  false
);
insert into public.match_participants (match_id, user_id, side) values
 ('c1080000-0000-4000-8000-000000000030','e1080000-0000-4000-8000-000000000002',1),
 ('c1080000-0000-4000-8000-000000000030','e1080000-0000-4000-8000-000000000003',1);
insert into public.golf_rounds (
  match_id, holes, round_kind, course_name, par, hole_pars
) values (
  'c1080000-0000-4000-8000-000000000030', 9, 'screen', 'OCR CC', 36,
  array[4,4,4,4,4,4,4,4,4]
);
insert into public.golf_scores (match_id, user_id, gross, hole_scores, mulligans_used) values
 ('c1080000-0000-4000-8000-000000000030','e1080000-0000-4000-8000-000000000002',40,array[5,5,5,5,4,4,4,4,4],0),
 ('c1080000-0000-4000-8000-000000000030','e1080000-0000-4000-8000-000000000003',42,array[5,5,5,5,5,5,4,4,4],0);

select test_as_user('e1080000-0000-4000-8000-000000000002');
select lives_ok(
  $$select public.edit_golf_scores(
    'c1080000-0000-4000-8000-000000000030'::uuid,
    '[{"user_id":"e1080000-0000-4000-8000-000000000003","gross":45,"hole_scores":[5,5,5,5,5,5,5,5,5],"mulligans_used":0}]'::jsonb,
    null
  )$$,
  '동반자 스코어 수정'
);

-- 로그·알림 행은 대상/타 회원 RLS로 안 보이므로 postgres로 집계
set local role postgres;
select is(
  (select count(*)::int from golf_score_entry_logs
    where match_id = 'c1080000-0000-4000-8000-000000000030'
      and target_user_id = 'e1080000-0000-4000-8000-000000000003'
      and entered_by = 'e1080000-0000-4000-8000-000000000002'),
  1,
  '스코어 입력 로그 기록'
);

select is(
  (select count(*)::int from notifications
    where user_id = 'e1080000-0000-4000-8000-000000000003'
      and key = 'match.score_entered'),
  1,
  '대상 회원 알림'
);

select test_as_user('e1080000-0000-4000-8000-000000000002');
select lives_ok(
  $$select public.edit_golf_scores(
    'c1080000-0000-4000-8000-000000000030'::uuid,
    '[{"user_id":"e1080000-0000-4000-8000-000000000002","gross":41,"hole_scores":[5,5,5,5,5,4,4,4,4],"mulligans_used":0}]'::jsonb,
    null
  )$$,
  '본인 스코어 수정'
);

set local role postgres;
select is(
  (select count(*)::int from notifications
    where user_id = 'e1080000-0000-4000-8000-000000000002'
      and key = 'match.score_entered'),
  0,
  '본인 입력은 알림 없음'
);

-- 회원 병합: 같은 club_id·usage_date면 count 합산 후 from 행 삭제
set local role postgres;
delete from member_scorecard_ocr_usage
where club_id = (select club_id from tmp_c)
  and usage_date = date '2099-01-15'
  and user_id in (
    'e1080000-0000-4000-8000-000000000002',
    'e1080000-0000-4000-8000-000000000003'
  );

insert into member_scorecard_ocr_usage (club_id, user_id, usage_date, count)
values
 ((select club_id from tmp_c),'e1080000-0000-4000-8000-000000000002',date '2099-01-15',2),
 ((select club_id from tmp_c),'e1080000-0000-4000-8000-000000000003',date '2099-01-15',3);

select public.merge_member_references(
  'e1080000-0000-4000-8000-000000000003'::uuid,
  'e1080000-0000-4000-8000-000000000002'::uuid
);

select is(
  (select count from member_scorecard_ocr_usage
    where club_id = (select club_id from tmp_c)
      and user_id = 'e1080000-0000-4000-8000-000000000002'
      and usage_date = date '2099-01-15'),
  5,
  '회원 병합 시 OCR usage count 합산'
);

select * from finish();
rollback;

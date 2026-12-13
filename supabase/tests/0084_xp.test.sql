-- T-050: XP·레벨 award_xp · 중복·일일 한도 · 트리거 · RLS
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('b0500000-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','xp-admin@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('b0500000-0000-4000-8000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','xp-a@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('b0500000-0000-4000-8000-000000000003','00000000-0000-0000-0000-000000000000','authenticated','authenticated','xp-b@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('b0500000-0000-4000-8000-000000000004','00000000-0000-0000-0000-000000000000','authenticated','authenticated','xp-out@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());

insert into public.profiles(id, nickname, timezone) values
 ('b0500000-0000-4000-8000-000000000001','xp-admin','Asia/Seoul'),
 ('b0500000-0000-4000-8000-000000000002','xp-a','Asia/Seoul'),
 ('b0500000-0000-4000-8000-000000000003','xp-b','Asia/Seoul'),
 ('b0500000-0000-4000-8000-000000000004','xp-out','Asia/Seoul');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('b0500000-0000-4000-8000-000000000001');
select public.create_club('XP클럽','jokgu',null,'KR','event_first',null);

create temporary table tmp_club as select id from clubs where name='XP클럽';

set local role postgres;
insert into club_members(club_id, user_id, role, status, display_name)
select (select id from tmp_club), u, 'member', 'active', n
from (values
  ('b0500000-0000-4000-8000-000000000002'::uuid,'xp-a'),
  ('b0500000-0000-4000-8000-000000000003'::uuid,'xp-b')
) v(u,n);

-- 시드
select ok(
  (select count(*)::int from xp_rules) = 7,
  'xp_rules 시드 7종'
);
select ok(
  (select xp_required from level_thresholds where level = 1) = 0
  and (select xp_required from level_thresholds where level = 2) = 80,
  'level_thresholds L1=0 L2=80'
);

-- P6: 클라이언트 xp_events insert 거부
select test_as_user('b0500000-0000-4000-8000-000000000002');
select throws_ok(
  format(
    $q$insert into xp_events(club_id,user_id,rule_key,amount,ref_id)
       values (%L,'b0500000-0000-4000-8000-000000000002','rsvp',5,'c0500000-0000-4000-8000-000000000099')$q$,
    (select id from tmp_club)
  ),
  '42501',
  null,
  'TC-DB-RLS: xp_events 클라이언트 insert 거부'
);

-- award_xp 직접: authenticated EXECUTE 없음
select throws_ok(
  format(
    $q$select public.award_xp(%L,'b0500000-0000-4000-8000-000000000002','rsvp','c0500000-0000-4000-8000-000000000099')$q$,
    (select id from tmp_club)
  ),
  '42501',
  null,
  'award_xp 는 authenticated EXECUTE 불가'
);

-- rsvp XP (일정당 1회)
select test_as_user('b0500000-0000-4000-8000-000000000001');
select public.upsert_event(jsonb_build_object(
  'club_id', (select id from tmp_club),
  'title', 'XP정모',
  'starts_at', now() + interval '2 day',
  'capacity', 20
));
create temporary table tmp_ev as
select id from events where club_id = (select id from tmp_club) and title = 'XP정모';

select test_as_user('b0500000-0000-4000-8000-000000000002');
select is(
  (public.rsvp((select id from tmp_ev), 'going', null)->>'xp_awarded')::int,
  5,
  'TC-DB-XP: 참석 응답 +5'
);
select is(
  (public.rsvp((select id from tmp_ev), 'not_going', null)->>'xp_awarded')::int,
  0,
  'TC-DB-XP: 같은 일정 재응답 XP 0'
);
select is(
  (select xp from club_members
   where club_id = (select id from tmp_club)
     and user_id = 'b0500000-0000-4000-8000-000000000002'),
  5::bigint,
  'club_members.xp = 5'
);

-- 출석 XP
select test_as_user('b0500000-0000-4000-8000-000000000001');
select public.confirm_attendance(
  (select id from tmp_ev),
  array['b0500000-0000-4000-8000-000000000002'::uuid]
);
select is(
  (select xp from club_members
   where club_id = (select id from tmp_club)
     and user_id = 'b0500000-0000-4000-8000-000000000002'),
  35::bigint,
  '출석 +30 → xp 35'
);

-- 경기 확정: match_confirmed + win (족구)
set local role postgres;
insert into matches (
  id, club_id, sport, event_id, played_at, status, entered_by, entered_as_admin, confirmed_at
) values (
  'c0500000-0000-4000-8000-000000000011',
  (select id from tmp_club),
  'jokgu',
  (select id from tmp_ev),
  now(),
  'pending',
  'b0500000-0000-4000-8000-000000000002',
  false,
  null
);
insert into match_participants(match_id, user_id, side, result) values
  ('c0500000-0000-4000-8000-000000000011', 'b0500000-0000-4000-8000-000000000002', 1, 1),
  ('c0500000-0000-4000-8000-000000000011', 'b0500000-0000-4000-8000-000000000003', 2, 0);
insert into jokgu_sets(match_id, set_no, side1, side2) values
  ('c0500000-0000-4000-8000-000000000011', 1, 15, 10),
  ('c0500000-0000-4000-8000-000000000011', 2, 15, 12);

select test_as_user('b0500000-0000-4000-8000-000000000003');
select public.confirm_match('c0500000-0000-4000-8000-000000000011');

select ok(
  (select xp from club_members
   where club_id = (select id from tmp_club)
     and user_id = 'b0500000-0000-4000-8000-000000000002')
  = 35 + 20 + 10, -- match_confirmed + win
  '승자: 확정+승리 XP'
);
select ok(
  (select xp from club_members
   where club_id = (select id from tmp_club)
     and user_id = 'b0500000-0000-4000-8000-000000000003')
  = 20 + 10, -- match_confirmed + confirm_other
  '패자·확인자: 확정+확인해주기 XP'
);

-- 일일 한도 match_confirmed (service_role 경로로 직접)
set local role postgres;
do $$
declare
  v_club uuid := (select id from tmp_club);
  v_user uuid := 'b0500000-0000-4000-8000-000000000002';
  v_base bigint;
  v_i int;
  v_ref uuid;
  v_awarded int := 0;
begin
  select xp into v_base from club_members where club_id = v_club and user_id = v_user;
  for v_i in 1..6 loop
    v_ref := ('d0500000-0000-4000-8000-0000000000' || lpad(v_i::text, 2, '0'))::uuid;
    -- 가짜 경기는 없고 ref만으로 award (한도 검사용)
    v_awarded := v_awarded + coalesce((
      public.award_xp(v_club, v_user, 'match_confirmed', v_ref)
     ->>'awarded'
    )::int, 0);
  end loop;
  perform set_config('test.daily_awarded', v_awarded::text, true);
  perform set_config('test.xp_after', (
    select xp::text from club_members where club_id = v_club and user_id = v_user
  ), true);
  perform set_config('test.xp_base', v_base::text, true);
end $$;

select ok(
  current_setting('test.daily_awarded')::int = 80
  and (current_setting('test.xp_after')::bigint - current_setting('test.xp_base')::bigint) = 80,
  'TC-DB-XP: match_confirmed 일일 한도 5 (이미 1건 → +80)'
);

-- 레벨업 경계
set local role postgres;
update club_members
set xp = 70, level = 1
where club_id = (select id from tmp_club)
  and user_id = 'b0500000-0000-4000-8000-000000000002';
select is(
  (public.award_xp(
    (select id from tmp_club),
    'b0500000-0000-4000-8000-000000000002',
    'attend',
    'e0500000-0000-4000-8000-000000000001'
  )->>'level')::int,
  2,
  'TC-DB-XP: 70+30 → 레벨 2'
);
select ok(
  (select count(*)::int from notifications
   where user_id = 'b0500000-0000-4000-8000-000000000002'
     and key = 'level.up') >= 1,
  '레벨업 알림 level.up'
);

-- 4주 연속 출석
set local role postgres;
do $$
declare
  v_club uuid := (select id from tmp_club);
  v_user uuid := 'b0500000-0000-4000-8000-000000000003';
  v_i int;
  v_ev uuid;
  v_ws date := (date_trunc('week', now() at time zone 'Asia/Seoul'))::date;
begin
  for v_i in 0..3 loop
    insert into events (id, club_id, kind, title, starts_at, qr_secret, created_by)
    values (
      gen_random_uuid(),
      v_club,
      'regular',
      'streak-' || v_i,
      ((v_ws - (v_i * 7) + 1)::timestamp at time zone 'Asia/Seoul'),
      'secret',
      'b0500000-0000-4000-8000-000000000001'
    )
    returning id into v_ev;
    insert into attendance (event_id, user_id, method, checked_by, checked_at)
    values (
      v_ev,
      v_user,
      'admin',
      'b0500000-0000-4000-8000-000000000001',
      ((v_ws - (v_i * 7) + 1)::timestamp at time zone 'Asia/Seoul')
    );
  end loop;
end $$;

select ok(
  public.evaluate_attendance_streaks() >= 1,
  'TC-DB-XP: 4주 연속 출석 streak4 지급'
);
select ok(
  exists (
    select 1 from xp_events
    where user_id = 'b0500000-0000-4000-8000-000000000003'
      and rule_key = 'streak4'
  ),
  'streak4 xp_events 행'
);

-- P8 읽기: 다른 클럽 회원도 xp_rules 읽기 가능
select test_as_user('b0500000-0000-4000-8000-000000000004');
select is(
  (select amount from xp_rules where key = 'rsvp'),
  5,
  'P8: xp_rules select using true'
);

-- 시퀀스/레벨 함수
set local role postgres;
select is(public.level_from_xp(0), 1, 'level_from_xp(0)=1');
select is(public.level_from_xp(80), 2, 'level_from_xp(80)=2');

select * from finish();
rollback;

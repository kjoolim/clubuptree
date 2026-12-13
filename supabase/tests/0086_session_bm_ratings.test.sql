-- T-137: close_session Elo 일괄 · edit_locked_game 재계산 · get_session_recap (FR-I12)
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('a1111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','o@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('b2222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','m1@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('c3333333-3333-4333-8333-333333333333','00000000-0000-0000-0000-000000000000','authenticated','authenticated','m2@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('d4444444-4444-4444-8444-444444444444','00000000-0000-0000-0000-000000000000','authenticated','authenticated','m3@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('e5555555-5555-4555-8555-555555555555','00000000-0000-0000-0000-000000000000','authenticated','authenticated','m4@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());

insert into public.profiles(id,nickname) values
 ('a1111111-1111-4111-8111-111111111111','운영'),
 ('b2222222-2222-4222-8222-222222222222','회원1'),
 ('c3333333-3333-4333-8333-333333333333','회원2'),
 ('d4444444-4444-4444-8444-444444444444','회원3'),
 ('e5555555-5555-4555-8555-555555555555','회원4');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.create_club('실력배드민턴','badminton',null,'KR','event_first',null);
reset role;

create temporary table tmp_c as
  select id as club from clubs where name='실력배드민턴';
grant select on tmp_c to authenticated;

insert into club_members(club_id,user_id,role,status)
select club, u, 'member', 'active'
from tmp_c,
     (values
       ('b2222222-2222-4222-8222-222222222222'::uuid),
       ('c3333333-3333-4333-8333-333333333333'::uuid),
       ('d4444444-4444-4444-8444-444444444444'::uuid),
       ('e5555555-5555-4555-8555-555555555555'::uuid)
     ) v(u);

insert into events (id, club_id, kind, title, starts_at, created_by)
select 'e7777777-7777-4777-8777-777777777777', club, 'regular', '목요',
       now() + interval '1 day', 'a1111111-1111-4111-8111-111111111111'
from tmp_c;

select test_as_user('a1111111-1111-4111-8111-111111111111');
select lives_ok(
  $$select public.open_session(jsonb_build_object(
      'event_id','e7777777-7777-4777-8777-777777777777',
      'courts','[{"no":1,"label":"1번","blocked":false}]'::jsonb
    ))$$,
  'open_session'
);
reset role;

create temporary table tmp_s as
  select id as sid from play_sessions
  where event_id = 'e7777777-7777-4777-8777-777777777777';
grant select on tmp_s to authenticated;

-- 체크인 4명
select test_as_user('a1111111-1111-4111-8111-111111111111');
select lives_ok($$select public.check_in((select sid from tmp_s), 'b2222222-2222-4222-8222-222222222222')$$, 'in1');
select lives_ok($$select public.check_in((select sid from tmp_s), 'c3333333-3333-4333-8333-333333333333')$$, 'in2');
select lives_ok($$select public.check_in((select sid from tmp_s), 'd4444444-4444-4444-8444-444444444444')$$, 'in3');
select lives_ok($$select public.check_in((select sid from tmp_s), 'e5555555-5555-4555-8555-555555555555')$$, 'in4');

-- 수동 finished 게임 1건 (RPC 경로를 흉내: 직접 insert 후 court path 대신 상태 맞춤)
reset role;
insert into session_games (
  id, session_id, seq, status, team1, team2, format, scores, winner, source, finished_at
)
select
  'f0000000-0000-4000-8000-000000000001',
  sid,
  1,
  'finished',
  array['b2222222-2222-4222-8222-222222222222'::uuid,'c3333333-3333-4333-8333-333333333333'::uuid],
  array['d4444444-4444-4444-8444-444444444444'::uuid,'e5555555-5555-4555-8555-555555555555'::uuid],
  '{"id":"f","label":"21점","points":21,"games_to_win":1}'::jsonb,
  '[{"t1":21,"t2":15}]'::jsonb,
  1,
  'manual',
  now()
from tmp_s;

update session_players set games_played = 1
where session_id = (select sid from tmp_s);

-- 닫기 전엔 bm_doubles 이벤트 없음
select is(
  (select count(*)::int from rating_events where metric = 'bm_doubles'),
  0,
  '닫기 전 실력 점수 이벤트 없음'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
select lives_ok($$select public.close_session((select sid from tmp_s))$$, 'close_session');

select is(
  (select count(*)::int from rating_events where metric = 'bm_doubles' and session_game_id = 'f0000000-0000-4000-8000-000000000001'),
  4,
  '닫으면 참가자 4명 실력 점수 이벤트'
);

select ok(
  (select value from player_ratings
   where user_id = 'b2222222-2222-4222-8222-222222222222' and metric = 'bm_doubles')
  > 1500,
  '이긴 팀 실력 점수 상승'
);

select ok(
  (select value from player_ratings
   where user_id = 'd4444444-4444-4444-8444-444444444444' and metric = 'bm_doubles')
  < 1500,
  '진 팀 실력 점수 하락'
);

-- 잠금 후 점수 뒤집기 → 재계산
select lives_ok(
  $$select public.edit_locked_game(
      'f0000000-0000-4000-8000-000000000001',
      '[{"t1":15,"t2":21}]'::jsonb,
      '점수 오기입'
    )$$,
  'edit_locked_game'
);

select ok(
  (select value from player_ratings
   where user_id = 'd4444444-4444-4444-8444-444444444444' and metric = 'bm_doubles')
  > 1500,
  '재계산 후 새 승자 점수 상승'
);

select ok(
  (select (get_session_recap((select sid from tmp_s))->'players') is not null),
  'get_session_recap players'
);

select ok(
  jsonb_array_length(public.get_bm_grade_leaderboard((select club from tmp_c), null, 50, 0)) >= 1,
  'get_bm_grade_leaderboard 행 있음'
);

select * from finish();
rollback;

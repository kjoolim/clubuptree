-- T-135: bm.called / bm.recall / bm.overtime / bm.edited
begin;
create extension if not exists pgtap with schema extensions;
select plan(23);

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
select public.create_club('알림배드민턴','badminton',null,'KR','event_first',null);
reset role;

create temporary table tmp_c as
  select id as club from clubs where name='알림배드민턴';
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
select 'e7777777-7777-4777-8777-777777777777', club, 'regular', '알림 정기',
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
  select id as sid, state_version as ver from play_sessions
  where event_id = 'e7777777-7777-4777-8777-777777777777';
grant select on tmp_s to authenticated;

select test_as_user('b2222222-2222-4222-8222-222222222222');
select lives_ok($$select public.check_in((select sid from tmp_s), null)$$, '회원1 체크인');
select test_as_user('c3333333-3333-4333-8333-333333333333');
select lives_ok($$select public.check_in((select sid from tmp_s), null)$$, '회원2 체크인');
select test_as_user('d4444444-4444-4444-8444-444444444444');
select lives_ok($$select public.check_in((select sid from tmp_s), null)$$, '회원3 체크인');
select test_as_user('e5555555-5555-4555-8555-555555555555');
select lives_ok($$select public.check_in((select sid from tmp_s), null)$$, '회원4 체크인');

select test_as_user('b2222222-2222-4222-8222-222222222222');
select lives_ok(
  $$select public.enqueue(
      (select sid from tmp_s), 'four',
      array[
        'b2222222-2222-4222-8222-222222222222'::uuid,
        'c3333333-3333-4333-8333-333333333333'::uuid,
        'd4444444-4444-4444-8444-444444444444'::uuid,
        'e5555555-5555-4555-8555-555555555555'::uuid
      ], 'any')$$,
  '4명 줄 서기'
);
reset role;

create temporary table tmp_q as
  select id as qid from session_queue
  where session_id = (select sid from tmp_s) and matched_game_id is null limit 1;

select ok(
  (select (public.apply_session_dispatch(
      (select sid from tmp_s),
      jsonb_build_array(jsonb_build_object(
        'team1', jsonb_build_array(
          'b2222222-2222-4222-8222-222222222222',
          'c3333333-3333-4333-8333-333333333333'),
        'team2', jsonb_build_array(
          'd4444444-4444-4444-8444-444444444444',
          'e5555555-5555-4555-8555-555555555555'),
        'source', 'four',
        'queue_entry_ids', jsonb_build_array((select qid from tmp_q))
      )),
      (select state_version from play_sessions where id = (select sid from tmp_s))
    )->>'assigned')::int) = 1,
  '코트 배정'
);

select is(
  (select count(*)::int from notifications where key = 'bm.called'
     and club_id = (select club from tmp_c)),
  4,
  'bm.called 4명 enqueue'
);

create temporary table tmp_g as
  select id as gid from session_games where session_id = (select sid from tmp_s) limit 1;
grant select on tmp_g to authenticated;

-- 호출 타임아웃 → 재알림 (still called)
update session_games
set called_at = now() - interval '10 minutes'
where id = (select gid from tmp_g);

select is(
  (select (public.process_session_timeouts((select sid from tmp_s))->>'reminded')::int),
  1,
  'call timeout → bm.recall 1회'
);
select is(
  (select count(*)::int from notifications where key = 'bm.recall'
     and club_id = (select club from tmp_c)),
  4,
  'bm.recall 4명'
);
select is(
  (select status from session_games where id = (select gid from tmp_g)),
  'called',
  '재알림 후에도 called 유지'
);

-- 재알림 후 한 번 더 초과 → void
update session_games
set recall_notified_at = now() - interval '10 minutes'
where id = (select gid from tmp_g);

select is(
  (select (public.process_session_timeouts((select sid from tmp_s))->>'recalled')::int),
  1,
  '재알림 후 timeout → void'
);
select is(
  (select status from session_games where id = (select gid from tmp_g)),
  'void',
  'void 상태'
);

-- overtime: 새 게임 배정 후 playing
select test_as_user('b2222222-2222-4222-8222-222222222222');
select lives_ok(
  $$select public.enqueue(
      (select sid from tmp_s), 'four',
      array[
        'b2222222-2222-4222-8222-222222222222'::uuid,
        'c3333333-3333-4333-8333-333333333333'::uuid,
        'd4444444-4444-4444-8444-444444444444'::uuid,
        'e5555555-5555-4555-8555-555555555555'::uuid
      ], 'any')$$,
  '다시 줄 서기'
);
reset role;

create temporary table tmp_q2 as
  select id as qid from session_queue
  where session_id = (select sid from tmp_s) and matched_game_id is null limit 1;

select ok(
  (select (public.apply_session_dispatch(
      (select sid from tmp_s),
      jsonb_build_array(jsonb_build_object(
        'team1', jsonb_build_array(
          'b2222222-2222-4222-8222-222222222222',
          'c3333333-3333-4333-8333-333333333333'),
        'team2', jsonb_build_array(
          'd4444444-4444-4444-8444-444444444444',
          'e5555555-5555-4555-8555-555555555555'),
        'source', 'four',
        'queue_entry_ids', jsonb_build_array((select qid from tmp_q2))
      )),
      (select state_version from play_sessions where id = (select sid from tmp_s))
    )->>'assigned')::int) >= 1,
  '두 번째 배정'
);

create temporary table tmp_g2 as
  select id as gid from session_games
  where session_id = (select sid from tmp_s) and status = 'called'
  order by called_at desc nulls last limit 1;
grant select on tmp_g2 to authenticated;

select test_as_user('b2222222-2222-4222-8222-222222222222');
select lives_ok($$select public.court_start((select gid from tmp_g2), null)$$, '코트 인');
reset role;

update session_games
set started_at = now() - interval '40 minutes'
where id = (select gid from tmp_g2);

select lives_ok(
  $$select public.process_session_timeouts((select sid from tmp_s))$$,
  'overtime 처리'
);
select is(
  (select count(*)::int from notifications where key = 'bm.overtime'
     and group_key = 'bm.overtime:' || (select gid from tmp_g2)::text),
  4,
  'bm.overtime 4명 1회'
);

-- 두 번째 tick에서도 중복 없음
select lives_ok(
  $$select public.process_session_timeouts((select sid from tmp_s))$$,
  'overtime 재호출'
);
select is(
  (select count(*)::int from notifications where key = 'bm.overtime'
     and group_key = 'bm.overtime:' || (select gid from tmp_g2)::text),
  4,
  'bm.overtime 중복 없음'
);

-- bm.edited: 점수 수정 → 편집자 제외 3명
select test_as_user('b2222222-2222-4222-8222-222222222222');
select lives_ok(
  $$select public.update_score((select gid from tmp_g2), '[{"t1":10,"t2":8}]'::jsonb, null)$$,
  '점수 수정'
);
reset role;

select is(
  (select count(*)::int from notifications where key = 'bm.edited'
     and group_key = 'bm.edited:' || (select gid from tmp_g2)::text),
  3,
  'bm.edited 편집자 제외 3명'
);

select is(
  (select count(*)::int from notifications
     where key = 'bm.edited'
       and user_id = 'b2222222-2222-4222-8222-222222222222'
       and group_key = 'bm.edited:' || (select gid from tmp_g2)::text),
  0,
  '편집자에게는 bm.edited 없음'
);

select finish();
rollback;

-- T-132: 배드민턴 게임판 (TC-DB-BM-01~07,09 · Realtime · apply_session_dispatch)
begin;
create extension if not exists pgtap with schema extensions;
select plan(39);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('a1111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','o@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('b2222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','m1@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('c3333333-3333-4333-8333-333333333333','00000000-0000-0000-0000-000000000000','authenticated','authenticated','m2@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('d4444444-4444-4444-8444-444444444444','00000000-0000-0000-0000-000000000000','authenticated','authenticated','m3@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('e5555555-5555-4555-8555-555555555555','00000000-0000-0000-0000-000000000000','authenticated','authenticated','m4@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('f6666666-6666-4666-8666-666666666666','00000000-0000-0000-0000-000000000000','authenticated','authenticated','out@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());

insert into public.profiles(id,nickname) values
 ('a1111111-1111-4111-8111-111111111111','운영'),
 ('b2222222-2222-4222-8222-222222222222','회원1'),
 ('c3333333-3333-4333-8333-333333333333','회원2'),
 ('d4444444-4444-4444-8444-444444444444','회원3'),
 ('e5555555-5555-4555-8555-555555555555','회원4'),
 ('f6666666-6666-4666-8666-666666666666','외부');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

create or replace function test_as_user_topic(p_uid uuid, p_topic text) returns void language plpgsql as $$
begin
  perform test_as_user(p_uid);
  perform set_config('realtime.topic', p_topic, true);
end; $$;

create or replace function test_send(p_topic text, p_extension text) returns boolean language plpgsql as $$
begin
  insert into realtime.messages (topic, extension, event, payload, private)
  values (p_topic, p_extension, 'tick', '{}'::jsonb, true);
  return true;
exception when insufficient_privilege then
  return false;
end; $$;

select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.create_club('배드민턴판','badminton',null,'KR','event_first',null);
reset role;

create temporary table tmp_c as
  select id as club from clubs where name='배드민턴판';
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
select 'e7777777-7777-4777-8777-777777777777', club, 'regular', '목요 정기',
       now() + interval '1 day', 'a1111111-1111-4111-8111-111111111111'
from tmp_c;

select test_as_user('b2222222-2222-4222-8222-222222222222');
select throws_ok(
  $$select public.open_session(jsonb_build_object(
      'event_id','e7777777-7777-4777-8777-777777777777',
      'courts','[{"no":1,"label":"1번","blocked":false},{"no":2,"label":"2번","blocked":false}]'::jsonb
    ))$$,
  'P0001', 'FORBIDDEN', '일반 회원은 open_session 거부'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
select lives_ok(
  $$select public.open_session(jsonb_build_object(
      'event_id','e7777777-7777-4777-8777-777777777777',
      'courts','[{"no":1,"label":"1번","blocked":false},{"no":2,"label":"2번","blocked":false}]'::jsonb
    ))$$,
  '운영진 open_session'
);
reset role;

create temporary table tmp_s as
  select id as sid, state_version as ver from play_sessions
  where event_id = 'e7777777-7777-4777-8777-777777777777';
grant select on tmp_s to authenticated;

select test_as_user('f6666666-6666-4666-8666-666666666666');
select is_empty(
  $$select 1 from play_sessions where id = (select sid from tmp_s)$$,
  '다른 클럽 회원은 play_sessions 조회 불가'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
select throws_ok(
  $$insert into session_players(session_id,user_id,state)
    values ((select sid from tmp_s),'b2222222-2222-4222-8222-222222222222','in')$$,
  '42501', NULL, 'session_players 직접 insert 거부'
);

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

select is(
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
    )->>'created')::int),
  1,
  'apply_session_dispatch가 게임 1건 생성'
);

select is(
  (select count(*)::int from session_games
    where session_id = (select sid from tmp_s) and status = 'called'),
  1,
  '빈 코트에 1게임 호출'
);

select throws_ok(
  $$insert into session_games(session_id,seq,status,court_no,team1,team2,format,source)
    values (
      (select sid from tmp_s), 99, 'called', 1,
      array['b2222222-2222-4222-8222-222222222222'::uuid,'c3333333-3333-4333-8333-333333333333'::uuid],
      array['d4444444-4444-4444-8444-444444444444'::uuid,'e5555555-5555-4555-8555-555555555555'::uuid],
      '{"id":"25x1","label":"25점 1게임","points":25,"games_to_win":1}'::jsonb,
      'manual'
    )$$,
  '23505', NULL, 'TC-DB-BM-01 코트 중복 고유 인덱스'
);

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
        'queue_entry_ids', '[]'::jsonb
      )),
      (select state_version from play_sessions where id = (select sid from tmp_s)) - 1
    )->>'discarded')::boolean),
  'TC-DB-BM-02 버전 불일치 시 후보 버림'
);
select is(
  (select count(*)::int from session_games where session_id = (select sid from tmp_s)),
  1,
  'TC-DB-BM-02 게임 1건 유지'
);

create temporary table tmp_g as
  select id as gid from session_games where session_id = (select sid from tmp_s) limit 1;
grant select on tmp_g to authenticated;

select test_as_user('b2222222-2222-4222-8222-222222222222');
select lives_ok($$select public.court_start((select gid from tmp_g), null)$$, '코트 인');
select lives_ok(
  $$select public.update_score((select gid from tmp_g), '[{"t1":10,"t2":8}]'::jsonb, null)$$,
  'TC-DB-BM-03 체크인 중 점수 수정'
);
reset role;
select is(
  (select count(*)::int from session_game_edits where game_id = (select gid from tmp_g)),
  1,
  'TC-DB-BM-03 이력 1건'
);

select test_as_user('b2222222-2222-4222-8222-222222222222');
select lives_ok(
  $$select public.update_score(
      (select gid from tmp_g),
      '[{"t1":10,"t2":8}]'::jsonb,
      '{"id":"21x3","label":"21점 3게임","points":21,"games_to_win":2,"deuce_cap":30}'::jsonb
    )$$,
  '방식 변경 요청'
);
reset role;
select ok(
  (select pending_format is not null from session_games where id = (select gid from tmp_g)),
  'TC-DB-BM-07 pending_format 대기'
);
select is(
  (select format->>'id' from session_games where id = (select gid from tmp_g)),
  (select default_format->>'id' from play_sessions where id = (select sid from tmp_s)),
  'TC-DB-BM-07 확정 전 format 불변'
);

select test_as_user('d4444444-4444-4444-8444-444444444444');
select lives_ok($$select public.confirm_format_change((select gid from tmp_g))$$, '상대 확인');
reset role;
select is(
  (select format->>'id' from session_games where id = (select gid from tmp_g)),
  '21x3',
  '방식 확정'
);

select test_as_user('b2222222-2222-4222-8222-222222222222');
select lives_ok($$select public.check_out((select sid from tmp_s), null)$$, '회원1 체크아웃');
select throws_ok(
  $$select public.update_score((select gid from tmp_g), '[{"t1":11,"t2":8}]'::jsonb, null)$$,
  'P0001', 'FORBIDDEN', 'TC-DB-BM-04 체크아웃 후 수정 거부'
);

select test_as_user('f6666666-6666-4666-8666-666666666666');
select throws_ok(
  $$select public.update_score((select gid from tmp_g), '[{"t1":12,"t2":8}]'::jsonb, null)$$,
  'P0001', 'FORBIDDEN', 'TC-DB-BM-05 비회원 수정 거부'
);

reset role;
update session_players set state='in', checked_out_at=null
where session_id=(select sid from tmp_s) and user_id='b2222222-2222-4222-8222-222222222222';
select test_as_user('c3333333-3333-4333-8333-333333333333');
select lives_ok(
  $$select public.court_finish((select gid from tmp_g), '[{"t1":21,"t2":15}]'::jsonb)$$,
  '코트 아웃'
);
reset role;

select test_as_user('a1111111-1111-4111-8111-111111111111');
select lives_ok($$select public.close_session((select sid from tmp_s))$$, '게임판 닫기');
select throws_ok(
  $$select public.edit_locked_game((select gid from tmp_g), '[{"t1":21,"t2":14}]'::jsonb, null)$$,
  'P0001', 'VALIDATION_FAILED', 'TC-DB-BM-06 사유 없음 거부'
);
select lives_ok(
  $$select public.edit_locked_game((select gid from tmp_g), '[{"t1":21,"t2":14}]'::jsonb, '점수 오타')$$,
  '닫힘 후 운영진 수정(사유)'
);
reset role;

insert into session_queue(session_id, mode, user_ids, game_type, created_by)
values (
  (select sid from tmp_s), 'solo',
  array['b2222222-2222-4222-8222-222222222222'::uuid],
  'any', 'a1111111-1111-4111-8111-111111111111'
);
select public.merge_member_references(
  'b2222222-2222-4222-8222-222222222222',
  'c3333333-3333-4333-8333-333333333333'
);
select ok(
  exists (
    select 1 from session_queue
    where session_id = (select sid from tmp_s)
      and 'c3333333-3333-4333-8333-333333333333' = any (user_ids)
      and not ('b2222222-2222-4222-8222-222222222222' = any (user_ids))
  ),
  'TC-DB-BM-09 queue user_ids 치환'
);
select ok(
  exists (
    select 1 from session_games
    where id = (select gid from tmp_g)
      and 'c3333333-3333-4333-8333-333333333333' = any (team1 || team2)
  ),
  'TC-DB-BM-09 team 배열에 병합 계정'
);

select ok(
  exists (
    select 1 from public.merge_member_reference_targets()
    where table_name = 'session_players' and column_name = 'user_id'
  ),
  'session_players 병합 목록'
);
select ok(
  exists (
    select 1 from public.merge_member_array_targets()
    where table_name = 'session_games' and column_name = 'team1'
  ),
  'session_games.team1 배열 병합 목록'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
select throws_ok(
  $$select public.apply_session_dispatch(
      (select sid from tmp_s), '[]'::jsonb, 0)$$,
  '42501', NULL, 'apply_session_dispatch는 authenticated 거부'
);
reset role;

insert into realtime.messages (topic, extension, event, payload, private)
select 'session:' || sid::text || ':board', 'broadcast', 'tick', '{}'::jsonb, true
from tmp_s;

select test_as_user_topic(
  'c3333333-3333-4333-8333-333333333333',
  (select 'session:' || sid::text || ':board' from tmp_s)
);
select is(
  (select count(*) from realtime.messages where topic = realtime.topic())::int,
  1,
  '클럽 회원은 board 채널 읽기'
);
select ok(test_send(realtime.topic(), 'presence'), '클럽 회원 presence');
reset role;

select test_as_user_topic(
  'f6666666-6666-4666-8666-666666666666',
  (select 'session:' || sid::text || ':board' from tmp_s)
);
select is(
  (select count(*) from realtime.messages where topic = realtime.topic())::int,
  0,
  '비회원은 board 채널 거부'
);
select ok(not test_send(realtime.topic(), 'broadcast'), '비회원 broadcast 거부');
reset role;

select test_as_user_topic(
  'a1111111-1111-4111-8111-111111111111',
  'session:not-a-uuid:board'
);
select ok(not test_send(realtime.topic(), 'broadcast'), 'uuid 아닌 토픽 거부');
reset role;

select * from finish();
rollback;

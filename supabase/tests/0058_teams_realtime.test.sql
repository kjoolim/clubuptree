-- T-033a: 편짜기 채널 event:{id}:teams 권한 (05_API §4, realtime.messages RLS)
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('a1111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','o@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('b2222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','m@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('c3333333-3333-4333-8333-333333333333','00000000-0000-0000-0000-000000000000','authenticated','authenticated','x@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());
insert into public.profiles(id,nickname) values
 ('a1111111-1111-4111-8111-111111111111','운영'),
 ('b2222222-2222-4222-8222-222222222222','회원'),
 ('c3333333-3333-4333-8333-333333333333','남의운영');

create or replace function test_as_user(p_uid uuid, p_topic text) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('realtime.topic', p_topic, true);
end; $$;

create or replace function test_send(p_topic text, p_extension text) returns boolean language plpgsql as $$
begin
  insert into realtime.messages (topic, extension, event, payload, private)
  values (p_topic, p_extension, 'saved', '{}'::jsonb, true);
  return true;
exception when insufficient_privilege then
  return false;
end; $$;

select test_as_user('a1111111-1111-4111-8111-111111111111', '');
select public.create_club('채널족구','jokgu',null,'KR','event_first',null);
reset role;
select test_as_user('c3333333-3333-4333-8333-333333333333', '');
select public.create_club('남의족구','jokgu',null,'KR','event_first',null);
reset role;

insert into club_members(club_id,user_id,role,status)
select id, 'b2222222-2222-4222-8222-222222222222', 'member', 'active' from clubs where name='채널족구';
insert into events (id, club_id, kind, title, starts_at, created_by)
select 'e5555555-5555-4555-8555-555555555555', id, 'regular', '목요 정기전',
       now() + interval '3 days', 'a1111111-1111-4111-8111-111111111111' from clubs where name='채널족구';

-- 읽기 확인용 메시지 (서버가 넣은 것처럼)
insert into realtime.messages (topic, extension, event, payload, private)
values ('event:e5555555-5555-4555-8555-555555555555:teams', 'broadcast', 'saved', '{}'::jsonb, true);

-- 편짜기 권한자(운영자)
select test_as_user('a1111111-1111-4111-8111-111111111111', 'event:e5555555-5555-4555-8555-555555555555:teams');
select is((select count(*) from realtime.messages where topic = realtime.topic())::int, 1, '편짜기 권한자는 채널을 읽는다');
select ok(test_send(realtime.topic(), 'broadcast'), '편짜기 권한자는 저장 알림을 보낸다');
select ok(test_send(realtime.topic(), 'presence'), '편짜기 권한자는 presence를 보낸다');
reset role;

-- 일반 회원 (클럽 기본: 운영진만 편짜기)
select test_as_user('b2222222-2222-4222-8222-222222222222', 'event:e5555555-5555-4555-8555-555555555555:teams');
select is((select count(*) from realtime.messages where topic = realtime.topic())::int, 0, '일반 회원은 채널을 못 읽는다');
select ok(not test_send(realtime.topic(), 'broadcast'), '일반 회원은 저장 알림을 못 보낸다');
reset role;

-- 다른 클럽 운영자
select test_as_user('c3333333-3333-4333-8333-333333333333', 'event:e5555555-5555-4555-8555-555555555555:teams');
select is((select count(*) from realtime.messages where topic = realtime.topic())::int, 0, '다른 클럽 운영진은 채널을 못 읽는다');
select ok(not test_send(realtime.topic(), 'presence'), '다른 클럽 운영진은 presence를 못 보낸다');
reset role;

-- 잘못된 토픽: 예외 없이 거부
select test_as_user('a1111111-1111-4111-8111-111111111111', 'event:not-a-uuid:teams');
select ok(not test_send(realtime.topic(), 'broadcast'), 'uuid가 아닌 토픽은 거부');
select test_as_user('a1111111-1111-4111-8111-111111111111', 'event:e5555555-5555-4555-8555-555555555555:rsvp');
select ok(not test_send(realtime.topic(), 'broadcast'), 'teams가 아닌 토픽은 거부');
select test_as_user('a1111111-1111-4111-8111-111111111111', 'event:e9999999-9999-4999-8999-999999999999:teams');
select ok(not test_send(realtime.topic(), 'broadcast'), '없는 일정은 거부');
reset role;

select * from finish();
rollback;

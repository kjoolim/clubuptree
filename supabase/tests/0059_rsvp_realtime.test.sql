-- 참석 인원 채널 event:{id}:rsvp 권한 (05_API §4, realtime.messages RLS)
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('a1111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','o@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('b2222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','m@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now()),
 ('c3333333-3333-4333-8333-333333333333','00000000-0000-0000-0000-000000000000','authenticated','authenticated','x@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());
insert into public.profiles(id,nickname) values
 ('a1111111-1111-4111-8111-111111111111','운영'),
 ('b2222222-2222-4222-8222-222222222222','회원'),
 ('c3333333-3333-4333-8333-333333333333','남의회원');

create or replace function test_as_user(p_uid uuid, p_topic text) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('realtime.topic', p_topic, true);
end; $$;

create or replace function test_visible() returns int language sql as $$
  select count(*)::int from realtime.messages where topic = realtime.topic();
$$;

select test_as_user('a1111111-1111-4111-8111-111111111111', '');
select public.create_club('참석족구','jokgu',null,'KR','event_first',null);
reset role;
select test_as_user('c3333333-3333-4333-8333-333333333333', '');
select public.create_club('남의족구','jokgu',null,'KR','event_first',null);
reset role;

insert into club_members(club_id,user_id,role,status)
select id, 'b2222222-2222-4222-8222-222222222222', 'member', 'active' from clubs where name='참석족구';
insert into events (id, club_id, kind, title, starts_at, created_by)
select 'e5555555-5555-4555-8555-555555555555', id, 'regular', '목요 정기전',
       now() + interval '3 days', 'a1111111-1111-4111-8111-111111111111' from clubs where name='참석족구';

insert into realtime.messages (topic, extension, event, payload, private) values
 ('event:e5555555-5555-4555-8555-555555555555:rsvp', 'broadcast', 'changed', '{}'::jsonb, true),
 ('event:not-a-uuid:rsvp', 'broadcast', 'changed', '{}'::jsonb, true),
 ('event:e5555555-5555-4555-8555-555555555555:teams', 'broadcast', 'changed', '{}'::jsonb, true),
 ('event:e9999999-9999-4999-8999-999999999999:rsvp', 'broadcast', 'changed', '{}'::jsonb, true);

select test_as_user('b2222222-2222-4222-8222-222222222222', 'event:e5555555-5555-4555-8555-555555555555:rsvp');
select is(test_visible(), 1, '클럽 회원은 참석 채널을 읽는다');
reset role;
select test_as_user('a1111111-1111-4111-8111-111111111111', 'event:e5555555-5555-4555-8555-555555555555:rsvp');
select is(test_visible(), 1, '클럽 운영자도 참석 채널을 읽는다');
reset role;

select test_as_user('c3333333-3333-4333-8333-333333333333', 'event:e5555555-5555-4555-8555-555555555555:rsvp');
select is(test_visible(), 0, '다른 클럽 회원은 참석 채널을 못 읽는다');
reset role;

select test_as_user('b2222222-2222-4222-8222-222222222222', 'event:not-a-uuid:rsvp');
select is(test_visible(), 0, 'uuid가 아닌 토픽은 예외 없이 거부');
select test_as_user('b2222222-2222-4222-8222-222222222222', 'event:e9999999-9999-4999-8999-999999999999:rsvp');
select is(test_visible(), 0, '없는 일정은 거부');
reset role;

select ok(
  exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'event_rsvps'),
  'event_rsvps는 Realtime 발행 대상'
);
select is(
  (select count(*)::int from pg_policies where schemaname = 'realtime' and tablename = 'messages' and policyname = 'rsvp_channel_select' and cmd = 'SELECT'),
  1, '참석 채널은 읽기 정책만 있다'
);

select * from finish();
rollback;

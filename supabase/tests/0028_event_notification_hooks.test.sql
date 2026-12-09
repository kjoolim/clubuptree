-- TC-DB-EV-02 승격 알림 · event.created · event.deadline
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select x.id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', x.email,
       crypt('pw', gen_salt('bf')), now(), '{"provider":"email"}'::jsonb, '{}'::jsonb, now(), now()
from (values
  ('a1111111-1111-4111-8111-111111111111'::uuid, 'o@ex.com'),
  ('b2222222-2222-4222-8222-222222222222'::uuid, 'm1@ex.com'),
  ('c3333333-3333-4333-8333-333333333333'::uuid, 'm2@ex.com')
) as x(id, email);
insert into public.profiles(id, nickname) values
 ('a1111111-1111-4111-8111-111111111111','o'),
 ('b2222222-2222-4222-8222-222222222222','m1'),
 ('c3333333-3333-4333-8333-333333333333','m2');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.create_club('알림일정','jokgu',null,'KR','event_first',null);
create temporary table tmp_club as select id as club_id from clubs where name='알림일정';
reset role;
insert into club_members(club_id,user_id,role,status)
select club_id, u, 'member', 'active' from tmp_club,
  (values
    ('b2222222-2222-4222-8222-222222222222'::uuid),
    ('c3333333-3333-4333-8333-333333333333'::uuid)
  ) as x(u);

-- event.created
select test_as_user('a1111111-1111-4111-8111-111111111111');
create temporary table tmp_ev as
select public.upsert_event(jsonb_build_object(
  'club_id', (select club_id from tmp_club),
  'title', '생성알림',
  'starts_at', now() + interval '3 days',
  'capacity', 1,
  'rsvp_deadline', now() + interval '90 minutes'
)) as event_id;

reset role;
select ok(
  (select count(*)::int from notifications where key='event.created'
    and club_id=(select club_id from tmp_club)) >= 1,
  'event.created enqueue'
);

-- TC-DB-EV-02 승격 알림
select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.rsvp((select event_id from tmp_ev), 'going', 'p1');
select test_as_user('b2222222-2222-4222-8222-222222222222');
select public.rsvp((select event_id from tmp_ev), 'going', 'p2');
select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.rsvp((select event_id from tmp_ev), 'not_going', 'p3');
reset role;
select ok(
  exists (
    select 1 from notifications
    where key='event.waitlist_promoted'
      and user_id='b2222222-2222-4222-8222-222222222222'
  ),
  'TC-DB-EV-02 승격 알림 enqueue'
);

-- event.deadline (마감 2시간 이내·미응답)
reset role;
select ok(
  public.enqueue_event_deadline_reminders() >= 1,
  'event.deadline 미응답자 enqueue'
);
select ok(
  exists (
    select 1 from notifications
    where key='event.deadline'
      and user_id='c3333333-3333-4333-8333-333333333333'
  ),
  '미응답 m2 에게 deadline'
);

select * from finish();
rollback;

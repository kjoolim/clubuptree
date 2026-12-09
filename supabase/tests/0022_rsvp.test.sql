-- T-021: TC-DB-EV-01·02·03
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select x.id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', x.email,
       crypt('pw', gen_salt('bf')), now(), '{"provider":"email"}'::jsonb, '{}'::jsonb, now(), now()
from (values
  ('a1111111-1111-4111-8111-111111111111'::uuid, 'o@ex.com'),
  ('b2222222-2222-4222-8222-222222222222'::uuid, 'm1@ex.com'),
  ('c3333333-3333-4333-8333-333333333333'::uuid, 'm2@ex.com'),
  ('d4444444-4444-4444-8444-444444444444'::uuid, 'm3@ex.com')
) as x(id, email);
insert into public.profiles(id, nickname) values
 ('a1111111-1111-4111-8111-111111111111','o'),
 ('b2222222-2222-4222-8222-222222222222','m1'),
 ('c3333333-3333-4333-8333-333333333333','m2'),
 ('d4444444-4444-4444-8444-444444444444','m3');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.create_club('RSVP클럽','jokgu',null,'KR','event_first',null);
create temporary table tmp_club as select id as club_id from clubs where name='RSVP클럽';

reset role;
insert into club_members(club_id,user_id,role,status)
select club_id, uid, 'member', 'active'
from tmp_club, (values
  ('b2222222-2222-4222-8222-222222222222'::uuid),
  ('c3333333-3333-4333-8333-333333333333'::uuid),
  ('d4444444-4444-4444-8444-444444444444'::uuid)
) u(uid);

select test_as_user('a1111111-1111-4111-8111-111111111111');
create temporary table tmp_event(event_id uuid);
insert into tmp_event
select public.upsert_event(jsonb_build_object(
  'club_id', (select club_id from tmp_club),
  'title', '정원2',
  'starts_at', now() + interval '2 days',
  'capacity', 2,
  'rsvp_deadline', now() + interval '1 day'
));

select is(
  (public.rsvp((select event_id from tmp_event), 'going', 'k1'))->>'status',
  'going', 'owner going'
);
select test_as_user('b2222222-2222-4222-8222-222222222222');
select is(
  (public.rsvp((select event_id from tmp_event), 'going', 'k2'))->>'status',
  'going', 'm1 going'
);
select test_as_user('c3333333-3333-4333-8333-333333333333');
select is(
  (public.rsvp((select event_id from tmp_event), 'going', 'k3'))->>'status',
  'waitlist',
  'TC-DB-EV-01 정원 초과 waitlist'
);
select is(
  ((public.rsvp((select event_id from tmp_event), 'going', 'k3b'))->>'waitlist_pos')::int,
  1,
  'TC-DB-EV-01 waitlist_pos=1'
);

select test_as_user('b2222222-2222-4222-8222-222222222222');
select public.rsvp((select event_id from tmp_event), 'not_going', 'k4');
reset role;
select is(
  (select status::text from event_rsvps
    where event_id=(select event_id from tmp_event)
      and user_id='c3333333-3333-4333-8333-333333333333'),
  'going',
  'TC-DB-EV-02 대기 자동 승격'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
create temporary table tmp_closed(event_id uuid);
insert into tmp_closed
select public.upsert_event(jsonb_build_object(
  'club_id', (select club_id from tmp_club),
  'title', '마감',
  'starts_at', now() + interval '3 days',
  'rsvp_deadline', now() - interval '1 hour'
));
select test_as_user('d4444444-4444-4444-8444-444444444444');
select throws_ok(
  format($q$select public.rsvp(%L::uuid, 'going', 'k5')$q$, (select event_id from tmp_closed)),
  'P0001', 'RSVP_CLOSED', 'TC-DB-EV-03 마감 후 회원 거부'
);
select test_as_user('a1111111-1111-4111-8111-111111111111');
select lives_ok(
  format($q$select public.rsvp(%L::uuid, 'going', 'k6')$q$, (select event_id from tmp_closed)),
  'TC-DB-EV-03 운영진은 마감 후에도 가능'
);

select * from finish();
rollback;

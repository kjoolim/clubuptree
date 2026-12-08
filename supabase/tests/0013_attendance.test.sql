-- T-022: TC-DB-EV-05·06
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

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
select public.create_club('출석클럽','jokgu',null,'KR','event_first',null);
create temporary table tmp_club as select id as club_id from clubs where name='출석클럽';

reset role;
insert into club_members(club_id,user_id,role,status)
select club_id, uid, 'member', 'active'
from tmp_club, (values
  ('b2222222-2222-4222-8222-222222222222'::uuid),
  ('c3333333-3333-4333-8333-333333333333'::uuid)
) u(uid);

select test_as_user('a1111111-1111-4111-8111-111111111111');
create temporary table tmp_event(event_id uuid);
insert into tmp_event
select public.upsert_event(jsonb_build_object(
  'club_id', (select club_id from tmp_club),
  'title', '출석일정',
  'starts_at', now() + interval '1 hour'
));

select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.rsvp((select event_id from tmp_event), 'going', 'a1');
select test_as_user('b2222222-2222-4222-8222-222222222222');
select public.rsvp((select event_id from tmp_event), 'going', 'b1');
select test_as_user('c3333333-3333-4333-8333-333333333333');
select public.rsvp((select event_id from tmp_event), 'going', 'c1');

-- TC-DB-EV-05: m1만 출석 확정 → m1 attendance, owner·m2 no_shows
select test_as_user('a1111111-1111-4111-8111-111111111111');
select is(
  (public.confirm_attendance(
    (select event_id from tmp_event),
    array['b2222222-2222-4222-8222-222222222222'::uuid]
  )->>'attended')::int,
  1,
  'TC-DB-EV-05 attended=1'
);
select is(
  (select count(*)::int from attendance
    where event_id=(select event_id from tmp_event)
      and user_id='b2222222-2222-4222-8222-222222222222'
      and method='admin'),
  1,
  'TC-DB-EV-05 attendance row'
);
select is(
  (select count(*)::int from no_shows where event_id=(select event_id from tmp_event)),
  2,
  'TC-DB-EV-05 no_shows for going absentees'
);

-- TC-DB-EV-06: QR 만료
create temporary table tmp_qr(event_id uuid);
insert into tmp_qr
select public.upsert_event(jsonb_build_object(
  'club_id', (select club_id from tmp_club),
  'title', 'QR일정',
  'starts_at', now() + interval '2 hours'
));

select test_as_user('a1111111-1111-4111-8111-111111111111');
create temporary table tmp_token as
select (public.issue_attendance_qr((select event_id from tmp_qr)))->>'token' as token;

-- 만료 토큰: 슈퍼유저로 서명 후 GUC에 넣어 authenticated가 읽게 한다
reset role;
select set_config(
  'test.expired_qr',
  (
    select
      e.id::text || '.' || floor(extract(epoch from now() - interval '60 seconds'))::bigint::text
        || '.' || encode(
          extensions.hmac(
            e.id::text || '.' || floor(extract(epoch from now() - interval '60 seconds'))::bigint::text,
            e.qr_secret,
            'sha256'
          ),
          'hex'
        )
    from events e
    where e.id = (select event_id from tmp_qr)
  ),
  true
);

select test_as_user('b2222222-2222-4222-8222-222222222222');
select throws_ok(
  format($q$select public.check_in_qr(%L)$q$, current_setting('test.expired_qr')),
  'P0001',
  'QR_EXPIRED',
  'TC-DB-EV-06 만료 토큰 거부'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
select lives_ok(
  format($q$select public.issue_attendance_qr(%L::uuid)$q$, (select event_id from tmp_qr)),
  '운영진 QR 발급'
);
select test_as_user('b2222222-2222-4222-8222-222222222222');
select is(
  (public.check_in_qr((select token from tmp_token)))->>'ok',
  'true',
  '유효 QR 체크인'
);

select * from finish();
rollback;

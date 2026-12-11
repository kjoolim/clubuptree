-- T-024: 알림 enqueue·disabled_keys·알림함
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select x.id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', x.email,
       crypt('pw', gen_salt('bf')), now(), '{"provider":"email"}'::jsonb, '{}'::jsonb, now(), now()
from (values
  ('a1111111-1111-4111-8111-111111111111'::uuid, 'o@ex.com'),
  ('b2222222-2222-4222-8222-222222222222'::uuid, 'm1@ex.com')
) as x(id, email);
insert into public.profiles(id, nickname) values
 ('a1111111-1111-4111-8111-111111111111','o'),
 ('b2222222-2222-4222-8222-222222222222','m1');

create or replace function test_as_user(p_uid uuid) returns void language plpgsql as $$
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end; $$;

select test_as_user('a1111111-1111-4111-8111-111111111111');
select public.create_club('알림클럽','jokgu',null,'KR','event_first',null);
create temporary table tmp_club as select id as club_id from clubs where name='알림클럽';
reset role;
insert into club_members(club_id,user_id,role,status)
select club_id,'b2222222-2222-4222-8222-222222222222','member','active' from tmp_club;

-- disabled key → enqueue null
select test_as_user('b2222222-2222-4222-8222-222222222222');
select public.update_notification_prefs(
  jsonb_build_object('disabled_keys', jsonb_build_array('notice.created'))
);
reset role;
select is(
  public.enqueue_notification(
    'b2222222-2222-4222-8222-222222222222',
    (select club_id from tmp_club),
    'notice.created',
    't', 'b', '{}'::jsonb, '/notice/x', null, now()
  ) is null,
  true,
  'disabled_keys 는 enqueue 생략'
);

select test_as_user('b2222222-2222-4222-8222-222222222222');
select public.update_notification_prefs(
  jsonb_build_object('disabled_keys', '[]'::jsonb)
);
reset role;
select ok(
  public.enqueue_notification(
    'b2222222-2222-4222-8222-222222222222',
    (select club_id from tmp_club),
    'notice.created',
    'push.notice.created.title',
    'push.notice.created.body',
    '{}'::jsonb,
    '/notice/x',
    null,
    now()
  ) is not null,
  'enqueue 성공'
);

select test_as_user('b2222222-2222-4222-8222-222222222222');
select is(
  jsonb_array_length(public.list_my_notifications(10)) >= 1,
  true,
  '알림함 목록'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
create temporary table tmp_n as
select public.upsert_notice(jsonb_build_object(
  'club_id', (select club_id from tmp_club),
  'title', '푸시공지',
  'body', '본문',
  'pinned', false
)) as notice_id;

reset role;
select is(
  (select count(*)::int from notifications
    where key='notice.created'
      and club_id=(select club_id from tmp_club)) >= 1,
  true,
  'upsert_notice → notice.created enqueue'
);

select test_as_user('a1111111-1111-4111-8111-111111111111');
select is(
  public.count_push_subscribers((select club_id from tmp_club)),
  0,
  '구독자 0명'
);

-- 방해금지 이연 (push-dispatch 전제). 시각 고정: quiet 22–08, 스케줄 23:00 KST → 다음날 08:00 KST
-- (quiet_start=quiet_end=0 + now()+10분 비교는 서울 자정 직전(UTC 14:50–14:59)에 플레이키)
select test_as_user('b2222222-2222-4222-8222-222222222222');
select public.update_notification_prefs(
  jsonb_build_object('quiet_start', 22, 'quiet_end', 8, 'disabled_keys', '[]'::jsonb)
);
reset role;
create temporary table tmp_quiet as
select public.enqueue_notification(
  'b2222222-2222-4222-8222-222222222222',
  (select club_id from tmp_club),
  'notice.created',
  't', 'b', '{}'::jsonb, '/notice/y', 'quiet-test',
  timestamptz '2024-01-15 14:00:00+00'
) as nid;
select is(
  (select n.scheduled_at from notifications n join tmp_quiet q on q.nid = n.id),
  timestamptz '2024-01-15 23:00:00+00',
  '방해금지 시 scheduled_at 이연'
);

select * from finish();
rollback;

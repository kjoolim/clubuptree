-- 0040: retry_count / failed_at · due 필터 · service_role only RPCs
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('e0000000-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','p@ex.com',crypt('pw',gen_salt('bf')),now(),'{"provider":"email"}'::jsonb,'{}'::jsonb,now(),now());

insert into public.profiles(id, nickname) values ('e0000000-0000-4000-8000-000000000001','p');

insert into public.notifications (id, user_id, key, title_key, body_key, params, deeplink, scheduled_at, retry_count)
values
  ('e1000000-0000-4000-8000-000000000001','e0000000-0000-4000-8000-000000000001','k','t','b','{}'::jsonb,'/x', now() - interval '1 minute', 0),
  ('e1000000-0000-4000-8000-000000000002','e0000000-0000-4000-8000-000000000001','k','t','b','{}'::jsonb,'/x', now() - interval '1 minute', 2),
  ('e1000000-0000-4000-8000-000000000003','e0000000-0000-4000-8000-000000000001','k','t','b','{}'::jsonb,'/x', now() - interval '1 minute', 3),
  ('e1000000-0000-4000-8000-000000000004','e0000000-0000-4000-8000-000000000001','k','t','b','{}'::jsonb,'/x', now() - interval '1 minute', 1);

update public.notifications
  set failed_at = now()
  where id = 'e1000000-0000-4000-8000-000000000004';

select is(
  (select count(*)::int from jsonb_array_elements(public.list_due_notifications(100))),
  2,
  'due: retry<3 이고 failed_at null 만'
);

select is(
  public.increment_notification_retries(array['e1000000-0000-4000-8000-000000000001'::uuid]),
  1,
  'increment_notification_retries 1행'
);

select is(
  (select retry_count from notifications where id = 'e1000000-0000-4000-8000-000000000001'),
  1,
  'retry_count +1'
);

select is(
  public.mark_notifications_failed(array['e1000000-0000-4000-8000-000000000002'::uuid]),
  1,
  'mark_notifications_failed'
);

select ok(
  (select failed_at is not null and retry_count >= 3
     from notifications where id = 'e1000000-0000-4000-8000-000000000002'),
  'failed_at 설정·retry>=3'
);

select ok(
  not has_function_privilege(
    'authenticated',
    'public.increment_notification_retries(uuid[])',
    'EXECUTE'
  ),
  'authenticated는 increment_notification_retries EXECUTE 없음'
);

select ok(
  not has_function_privilege(
    'authenticated',
    'public.mark_notifications_failed(uuid[])',
    'EXECUTE'
  ),
  'authenticated는 mark_notifications_failed EXECUTE 없음'
);

select * from finish();
rollback;

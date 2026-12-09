-- push-dispatch retry/failed (0040 avoids M3 0031-0039 collision)
--
-- Vault / Edge (0030 invoke_push_dispatch):
--   vault.decrypted_secrets.name = push_dispatch_bearer
--     MUST equal Edge Function secret PUSH_DISPATCH_SECRET
--   Authorization: Bearer <that value> only (no service_role key fallback)

alter table public.notifications
  add column if not exists retry_count int not null default 0
    check (retry_count >= 0),
  add column if not exists failed_at timestamptz;

comment on column public.notifications.retry_count is 'Web Push 실패 누적. 3 이상이면 failed_at 설정';
comment on column public.notifications.failed_at is '재시도 한도 초과 시각. due 목록에서 제외';

-- due: 미발송·미실패·재시도 한도 미만
create or replace function public.list_due_notifications(p_limit int default 100)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  return coalesce((
    select jsonb_agg(to_jsonb(x))
    from (
      select n.id, n.user_id, n.club_id, n.key, n.group_key, n.title_key, n.body_key,
             n.params, n.deeplink, n.scheduled_at, n.retry_count
      from public.notifications n
      where n.sent_at is null
        and n.failed_at is null
        and n.retry_count < 3
        and n.scheduled_at <= now()
      order by n.scheduled_at
      limit greatest(1, least(coalesce(p_limit, 100), 500))
    ) x
  ), '[]'::jsonb);
end;
$$;

create or replace function public.increment_notification_retries(p_ids uuid[])
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count int;
begin
  update public.notifications
  set retry_count = retry_count + 1
  where id = any (coalesce(p_ids, array[]::uuid[]))
    and sent_at is null
    and failed_at is null;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function public.mark_notifications_failed(p_ids uuid[])
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count int;
begin
  update public.notifications
  set retry_count = greatest(retry_count + 1, 3),
      failed_at = now()
  where id = any (coalesce(p_ids, array[]::uuid[]))
    and sent_at is null
    and failed_at is null;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.list_due_notifications(int) from public, anon, authenticated;
revoke all on function public.increment_notification_retries(uuid[]) from public, anon, authenticated;
revoke all on function public.mark_notifications_failed(uuid[]) from public, anon, authenticated;

grant execute on function public.list_due_notifications(int) to service_role;
grant execute on function public.increment_notification_retries(uuid[]) to service_role;
grant execute on function public.mark_notifications_failed(uuid[]) to service_role;

-- notifications SELECT 만 (기존과 동일 유지)
revoke all on table public.notifications from public, anon, authenticated;
grant select on table public.notifications to authenticated;

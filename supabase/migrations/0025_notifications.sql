-- T-024: 알림함·푸시 토큰·prefs + enqueue (Web Push 발송은 Edge push-dispatch)

create table public.push_tokens (
  token text primary key,
  user_id uuid not null references public.profiles on delete cascade,
  platform text not null check (platform in ('ios', 'android', 'web')),
  web_keys jsonb,
  user_agent text,
  updated_at timestamptz not null default now(),
  constraint push_tokens_web_keys_required check (platform <> 'web' or web_keys is not null)
);

create table public.notification_prefs (
  user_id uuid primary key references public.profiles on delete cascade,
  disabled_keys text[] not null default '{}',
  quiet_start int not null default 22 check (quiet_start >= 0 and quiet_start <= 23),
  quiet_end int not null default 8 check (quiet_end >= 0 and quiet_end <= 23)
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  club_id uuid references public.clubs on delete cascade,
  key text not null,
  group_key text,
  title_key text not null,
  body_key text not null,
  params jsonb not null default '{}'::jsonb,
  deeplink text not null,
  scheduled_at timestamptz not null default now(),
  sent_at timestamptz,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index notifications_due_idx on public.notifications (scheduled_at) where sent_at is null;
create index notifications_user_created_idx on public.notifications (user_id, created_at desc);

alter table public.push_tokens enable row level security;
alter table public.notification_prefs enable row level security;
alter table public.notifications enable row level security;

create policy push_tokens_own on public.push_tokens
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy notification_prefs_own on public.notification_prefs
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy notifications_select_own on public.notifications
  for select using (user_id = auth.uid());

-- insert는 security definer / service_role 만 (P6)

revoke all on table public.push_tokens from public, anon, authenticated;
revoke all on table public.notification_prefs from public, anon, authenticated;
revoke all on table public.notifications from public, anon, authenticated;
grant select on table public.push_tokens to authenticated;
grant select on table public.notification_prefs to authenticated;
grant select on table public.notifications to authenticated;

-- 알림 큐잉 (내부·RPC에서 호출)
create or replace function public.enqueue_notification(
  p_user_id uuid,
  p_club_id uuid,
  p_key text,
  p_title_key text,
  p_body_key text,
  p_params jsonb,
  p_deeplink text,
  p_group_key text default null,
  p_scheduled_at timestamptz default now()
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_prefs public.notification_prefs%rowtype;
  v_sched timestamptz := coalesce(p_scheduled_at, now());
  v_hour int;
begin
  if p_user_id is null or p_key is null or p_deeplink is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select * into v_prefs from public.notification_prefs where user_id = p_user_id;
  if found and p_key = any (v_prefs.disabled_keys) then
    return null;
  end if;

  -- 방해금지: Asia/Seoul 기준 시 → 다음날 quiet_end 로 이연 (일정 예외는 추후)
  if found then
    v_hour := extract(hour from (v_sched at time zone 'Asia/Seoul'))::int;
    if v_prefs.quiet_start < v_prefs.quiet_end then
      if v_hour >= v_prefs.quiet_start and v_hour < v_prefs.quiet_end then
        v_sched := date_trunc('day', v_sched at time zone 'Asia/Seoul')
          at time zone 'Asia/Seoul'
          + make_interval(hours => v_prefs.quiet_end);
      end if;
    else
      if v_hour >= v_prefs.quiet_start or v_hour < v_prefs.quiet_end then
        if v_hour >= v_prefs.quiet_start then
          v_sched := date_trunc('day', v_sched at time zone 'Asia/Seoul')
            at time zone 'Asia/Seoul'
            + interval '1 day'
            + make_interval(hours => v_prefs.quiet_end);
        else
          v_sched := date_trunc('day', v_sched at time zone 'Asia/Seoul')
            at time zone 'Asia/Seoul'
            + make_interval(hours => v_prefs.quiet_end);
        end if;
      end if;
    end if;
  end if;

  insert into public.notifications (
    user_id, club_id, key, group_key, title_key, body_key, params, deeplink, scheduled_at
  ) values (
    p_user_id, p_club_id, p_key, p_group_key, p_title_key, p_body_key,
    coalesce(p_params, '{}'::jsonb), p_deeplink, v_sched
  ) returning id into v_id;

  return v_id;
end;
$$;

create or replace function public.enqueue_club_notification(
  p_club_id uuid,
  p_key text,
  p_title_key text,
  p_body_key text,
  p_params jsonb,
  p_deeplink text,
  p_group_key text default null
)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid;
  v_count int := 0;
  v_id uuid;
begin
  for v_uid in
    select user_id from public.club_members
    where club_id = p_club_id and status = 'active'
  loop
    v_id := public.enqueue_notification(
      v_uid, p_club_id, p_key, p_title_key, p_body_key, p_params, p_deeplink, p_group_key, now()
    );
    if v_id is not null then
      v_count := v_count + 1;
    end if;
  end loop;
  return v_count;
end;
$$;

-- upsert_notice에 notice.created 연결
create or replace function public.upsert_notice(p_notice jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid := nullif(p_notice->>'id', '')::uuid;
  v_club uuid := nullif(p_notice->>'club_id', '')::uuid;
  v_title text := nullif(trim(coalesce(p_notice->>'title', '')), '');
  v_body text := coalesce(p_notice->>'body', '');
  v_pinned boolean := coalesce((p_notice->>'pinned')::boolean, false);
  v_pinned_count int;
  v_is_new boolean := false;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if v_club is null or v_title is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(v_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  if v_pinned then
    select count(*)::int into v_pinned_count
    from public.notices
    where club_id = v_club and pinned and (v_id is null or id <> v_id);
    if v_pinned_count >= 3 then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end if;

  if v_id is null then
    insert into public.notices (club_id, title, body, pinned, created_by)
    values (v_club, v_title, v_body, v_pinned, v_uid)
    returning id into v_id;
    v_is_new := true;
  else
    update public.notices n
    set title = v_title,
        body = v_body,
        pinned = v_pinned
    where n.id = v_id and n.club_id = v_club;
    if not found then
      raise exception 'NOT_FOUND' using errcode = 'P0001';
    end if;
  end if;

  if v_is_new then
    perform public.enqueue_club_notification(
      v_club,
      'notice.created',
      'push.notice.created.title',
      'push.notice.created.body',
      jsonb_build_object('notice_id', v_id, 'title', v_title),
      '/notice/' || v_id::text,
      'notice.created:' || v_id::text
    );
  end if;

  return v_id;
end;
$$;

create or replace function public.register_push_token(
  p_token text,
  p_platform text,
  p_web_keys jsonb default null,
  p_user_agent text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if p_token is null or length(trim(p_token)) = 0 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if p_platform not in ('ios', 'android', 'web') then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if p_platform = 'web' and p_web_keys is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  insert into public.push_tokens (token, user_id, platform, web_keys, user_agent, updated_at)
  values (p_token, v_uid, p_platform, p_web_keys, p_user_agent, now())
  on conflict (token) do update
  set user_id = excluded.user_id,
      platform = excluded.platform,
      web_keys = excluded.web_keys,
      user_agent = excluded.user_agent,
      updated_at = now();
end;
$$;

create or replace function public.unregister_push_token(p_token text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  delete from public.push_tokens where token = p_token and user_id = v_uid;
end;
$$;

create or replace function public.get_notification_prefs()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.notification_prefs%rowtype;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  select * into v_row from public.notification_prefs where user_id = v_uid;
  if not found then
    return jsonb_build_object(
      'disabled_keys', '[]'::jsonb,
      'quiet_start', 22,
      'quiet_end', 8
    );
  end if;
  return jsonb_build_object(
    'disabled_keys', to_jsonb(v_row.disabled_keys),
    'quiet_start', v_row.quiet_start,
    'quiet_end', v_row.quiet_end
  );
end;
$$;

create or replace function public.update_notification_prefs(p_patch jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;

  insert into public.notification_prefs (user_id, disabled_keys, quiet_start, quiet_end)
  values (
    v_uid,
    coalesce(
      (select array_agg(x) from jsonb_array_elements_text(coalesce(p_patch->'disabled_keys', '[]'::jsonb)) as x),
      '{}'::text[]
    ),
    coalesce((p_patch->>'quiet_start')::int, 22),
    coalesce((p_patch->>'quiet_end')::int, 8)
  )
  on conflict (user_id) do update
  set disabled_keys = case
        when p_patch ? 'disabled_keys' then coalesce(
          (select array_agg(x) from jsonb_array_elements_text(p_patch->'disabled_keys') as x),
          '{}'::text[]
        )
        else public.notification_prefs.disabled_keys
      end,
      quiet_start = coalesce((p_patch->>'quiet_start')::int, public.notification_prefs.quiet_start),
      quiet_end = coalesce((p_patch->>'quiet_end')::int, public.notification_prefs.quiet_end);

  return public.get_notification_prefs();
end;
$$;

create or replace function public.list_my_notifications(p_limit int default 50)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;

  return coalesce((
    select jsonb_agg(to_jsonb(x) order by x.created_at desc)
    from (
      select id, club_id, key, title_key, body_key, params, deeplink, scheduled_at, sent_at, read_at, created_at
      from public.notifications
      where user_id = v_uid
      order by created_at desc
      limit greatest(1, least(coalesce(p_limit, 50), 100))
    ) x
  ), '[]'::jsonb);
end;
$$;

create or replace function public.mark_notification_read(p_notification_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  update public.notifications
  set read_at = coalesce(read_at, now())
  where id = p_notification_id and user_id = v_uid;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.count_push_subscribers(p_club_id uuid)
returns int
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  return (
    select count(distinct t.user_id)::int
    from public.push_tokens t
    join public.club_members m on m.user_id = t.user_id
    where m.club_id = p_club_id and m.status = 'active'
  );
end;
$$;

-- Edge push-dispatch가 호출: due 행 + 토큰 조회용 (service_role)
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
             n.params, n.deeplink, n.scheduled_at
      from public.notifications n
      where n.sent_at is null and n.scheduled_at <= now()
      order by n.scheduled_at
      limit greatest(1, least(coalesce(p_limit, 100), 500))
    ) x
  ), '[]'::jsonb);
end;
$$;

create or replace function public.mark_notifications_sent(p_ids uuid[])
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count int;
begin
  update public.notifications
  set sent_at = now()
  where id = any (coalesce(p_ids, array[]::uuid[])) and sent_at is null;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function public.delete_push_token_service(p_token text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.push_tokens where token = p_token;
end;
$$;

-- 병합 대상에 알림 테이블 추가 (generic update 분기 사용; prefs는 PK 충돌 시 삭제)
create or replace function public.merge_member_reference_targets()
returns table(table_name text, column_name text)
language sql
immutable
as $$
  values
    ('club_members', 'user_id'),
    ('club_members', 'removed_by'),
    ('invites', 'created_by'),
    ('term_officers', 'user_id'),
    ('home_layouts', 'published_by'),
    ('audit_logs', 'actor_id'),
    ('clubs', 'created_by'),
    ('club_settings', 'payer_user_id'),
    ('roster_links', 'placeholder_id'),
    ('roster_links', 'created_by'),
    ('roster_links', 'claimed_by'),
    ('member_private', 'user_id'),
    ('member_private', 'updated_by'),
    ('profiles', 'merged_into'),
    ('events', 'created_by'),
    ('event_facilitators', 'user_id'),
    ('event_rsvps', 'user_id'),
    ('attendance', 'user_id'),
    ('attendance', 'checked_by'),
    ('no_shows', 'user_id'),
    ('notices', 'created_by'),
    ('notice_reads', 'user_id'),
    ('push_tokens', 'user_id'),
    ('notification_prefs', 'user_id'),
    ('notifications', 'user_id')
$$;

revoke execute on function public.merge_member_reference_targets() from public, anon, authenticated;

revoke execute on function public.enqueue_notification(uuid, uuid, text, text, text, jsonb, text, text, timestamptz)
  from public, anon, authenticated;
revoke execute on function public.enqueue_club_notification(uuid, text, text, text, jsonb, text, text)
  from public, anon, authenticated;
revoke execute on function public.list_due_notifications(int) from public, anon, authenticated;
revoke execute on function public.mark_notifications_sent(uuid[]) from public, anon, authenticated;
revoke execute on function public.delete_push_token_service(text) from public, anon, authenticated;

grant execute on function public.enqueue_notification(uuid, uuid, text, text, text, jsonb, text, text, timestamptz)
  to service_role;
grant execute on function public.enqueue_club_notification(uuid, text, text, text, jsonb, text, text)
  to service_role;
grant execute on function public.list_due_notifications(int) to service_role;
grant execute on function public.mark_notifications_sent(uuid[]) to service_role;
grant execute on function public.delete_push_token_service(text) to service_role;

grant execute on function public.register_push_token(text, text, jsonb, text) to authenticated;
grant execute on function public.unregister_push_token(text) to authenticated;
grant execute on function public.get_notification_prefs() to authenticated;
grant execute on function public.update_notification_prefs(jsonb) to authenticated;
grant execute on function public.list_my_notifications(int) to authenticated;
grant execute on function public.mark_notification_read(uuid) to authenticated;
grant execute on function public.count_push_subscribers(uuid) to authenticated;

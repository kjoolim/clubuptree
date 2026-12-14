-- T-073: 용량 알림·관리 (FR-G12·G13, FLOW-11, SCR-422, NFR-11, 05 §3.11)
-- admin_cost_daily, 대시보드 RPC, 삭제 30일 영구 삭제·대사, cron(04:00/05:00 KST)
-- migration 0100 (main 0099+1) — 올리기 직전 main 마지막 번호 재확인

-- ══════════════════════════════════════════════════════════════
-- 1. admin_cost_daily (P6 서버 전용, NFR-11)
-- ══════════════════════════════════════════════════════════════

create table public.admin_cost_daily (
  day date not null,
  club_id uuid not null references public.clubs on delete cascade,
  storage_bytes bigint not null check (storage_bytes >= 0),
  estimated_usd_micros bigint not null check (estimated_usd_micros >= 0),
  file_count int not null default 0 check (file_count >= 0),
  created_at timestamptz not null default now(),
  primary key (day, club_id)
);
comment on table public.admin_cost_daily is
  '클럽별 일일 스토리지 원가 집계 (NFR-11, R2 $0.015/GB·월). 클라이언트 접근 없음';

create index admin_cost_daily_day_idx on public.admin_cost_daily (day desc);

alter table public.admin_cost_daily enable row level security;
-- P6: 정책 없음

revoke all on table public.admin_cost_daily from public, anon, authenticated;
grant all on table public.admin_cost_daily to service_role;

-- ══════════════════════════════════════════════════════════════
-- 2. last_alert_pct 재설정 헬퍼 + media_deduct_usage 갱신 (FR-G13)
-- ══════════════════════════════════════════════════════════════

create or replace function public.storage_alert_floor(p_used_pct numeric)
returns int
language sql
immutable
set search_path = public
as $$
  select case
    when p_used_pct >= 100 then 100
    when p_used_pct >= 95 then 95
    when p_used_pct >= 80 then 80
    else 0
  end;
$$;

comment on function public.storage_alert_floor(numeric) is
  '사용률에 맞는 last_alert_pct 하한 (core effectiveAlertFloor, T-073)';

revoke all on function public.storage_alert_floor(numeric) from public, anon, authenticated;
grant execute on function public.storage_alert_floor(numeric) to service_role;

create or replace function public.media_deduct_usage(
  p_club_id uuid,
  p_bytes bigint,
  p_files int
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.storage_usage%rowtype;
  v_pct numeric;
begin
  select * into v from public.storage_usage where club_id = p_club_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  update public.storage_usage
  set
    used_bytes = greatest(0, used_bytes - greatest(coalesce(p_bytes, 0), 0)),
    file_count = greatest(0, file_count - greatest(coalesce(p_files, 0), 0))
  where club_id = p_club_id
  returning * into v;

  -- 사용량 하락 시 알림 층 재설정 (다시 80% 넘으면 알림)
  if v.quota_bytes > 0 then
    v_pct := ((v.used_bytes + v.reserved_bytes)::numeric / v.quota_bytes) * 100;
  else
    v_pct := case when (v.used_bytes + v.reserved_bytes) > 0 then 100 else 0 end;
  end if;
  update public.storage_usage
  set last_alert_pct = public.storage_alert_floor(v_pct)
  where club_id = p_club_id
  returning * into v;

  return jsonb_build_object(
    'used_bytes', v.used_bytes,
    'reserved_bytes', v.reserved_bytes,
    'quota_bytes', v.quota_bytes,
    'file_count', v.file_count,
    'last_alert_pct', v.last_alert_pct
  );
end;
$$;

revoke all on function public.media_deduct_usage(uuid, bigint, int) from public, anon, authenticated;
grant execute on function public.media_deduct_usage(uuid, bigint, int) to service_role;

-- ══════════════════════════════════════════════════════════════
-- 3. 운영진 용량 대시보드 (FR-G12, SCR-422) — uploader 미노출
-- ══════════════════════════════════════════════════════════════

create or replace function public.get_storage_dashboard(p_club_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.storage_usage%rowtype;
  v_pct numeric;
  v_plan text;
  v_albums jsonb;
  v_large jsonb;
begin
  if p_club_id is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if auth.uid() is null then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  select * into v from public.storage_usage where club_id = p_club_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;

  if v.quota_bytes > 0 then
    v_pct := round(((v.used_bytes + v.reserved_bytes)::numeric / v.quota_bytes) * 100, 1);
  else
    v_pct := case when (v.used_bytes + v.reserved_bytes) > 0 then 100 else 0 end;
  end if;

  -- club_subscriptions 는 T-074. 현재는 quota 와 맞는 base 플랜 추정
  select p.code into v_plan
  from public.plans p
  where p.kind = 'base' and p.active and p.quota_bytes = v.quota_bytes
  order by p.code
  limit 1;
  if v_plan is null then
    v_plan := 'free';
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'album_id', x.album_id,
      'title', x.title,
      'bytes', x.bytes,
      'file_count', x.file_count
    )
    order by x.bytes desc
  ), '[]'::jsonb)
  into v_albums
  from (
    select
      a.id as album_id,
      a.title,
      coalesce(sum(m.total_bytes), 0)::bigint as bytes,
      count(m.id)::int as file_count
    from public.albums a
    left join public.media m
      on m.album_id = a.id
     and m.status = 'ready'
     and m.deleted_at is null
    where a.club_id = p_club_id
    group by a.id, a.title
  ) x;

  -- 큰 파일: 업로더·개인 식별자 없이 앨범·크기만 (개인 업로드 내역 비노출)
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'media_id', y.id,
      'album_id', y.album_id,
      'album_title', y.album_title,
      'kind', y.kind,
      'total_bytes', y.total_bytes,
      'created_at', y.created_at
    )
    order by y.total_bytes desc
  ), '[]'::jsonb)
  into v_large
  from (
    select
      m.id,
      m.album_id,
      a.title as album_title,
      m.kind,
      m.total_bytes,
      m.created_at
    from public.media m
    left join public.albums a on a.id = m.album_id
    where m.club_id = p_club_id
      and m.status = 'ready'
      and m.deleted_at is null
    order by m.total_bytes desc
    limit 50
  ) y;

  return jsonb_build_object(
    'club_id', p_club_id,
    'used_bytes', v.used_bytes,
    'reserved_bytes', v.reserved_bytes,
    'quota_bytes', v.quota_bytes,
    'file_count', v.file_count,
    'last_alert_pct', v.last_alert_pct,
    'reconciled_at', v.reconciled_at,
    'usage_pct', v_pct,
    'plan_code', v_plan,
    'albums', v_albums,
    'large_media', v_large
  );
end;
$$;

comment on function public.get_storage_dashboard(uuid) is
  '운영진 용량 대시보드 (FR-G12, SCR-422). large_media에 uploader 없음';

revoke all on function public.get_storage_dashboard(uuid) from public, anon, authenticated;
grant execute on function public.get_storage_dashboard(uuid) to authenticated, service_role;

-- ══════════════════════════════════════════════════════════════
-- 4. 30일 휴지통 영구 삭제 후보·확정 (service_role, 05 §3.4)
-- ══════════════════════════════════════════════════════════════

create or replace function public.list_purgeable_media(
  p_now timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'media_id', m.id,
        'club_id', m.club_id,
        'key_prefix', m.key_prefix,
        'deleted_at', m.deleted_at
      )
      order by m.deleted_at
    )
    from public.media m
    where m.status = 'deleted'
      and m.deleted_at is not null
      and m.deleted_at < p_now - interval '30 days'
  ), '[]'::jsonb);
end;
$$;

comment on function public.list_purgeable_media(timestamptz) is
  '소프트 삭제 30일 경과 미디어 (R2 영구 삭제 후보). service_role 전용';

create or replace function public.purge_media_hard(p_media_ids uuid[])
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_n int;
begin
  if p_media_ids is null or cardinality(p_media_ids) = 0 then
    return 0;
  end if;
  delete from public.media
  where id = any (p_media_ids)
    and status = 'deleted';
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

comment on function public.purge_media_hard(uuid[]) is
  'R2 객체 삭제 후 media 행 하드 삭제. service_role 전용';

revoke all on function public.list_purgeable_media(timestamptz) from public, anon, authenticated;
revoke all on function public.purge_media_hard(uuid[]) from public, anon, authenticated;
grant execute on function public.list_purgeable_media(timestamptz) to service_role;
grant execute on function public.purge_media_hard(uuid[]) to service_role;

-- ══════════════════════════════════════════════════════════════
-- 5. DB 대사 + 임계 알림 보정 (FR-G10·G13)
-- ══════════════════════════════════════════════════════════════

create or replace function public.reconcile_club_storage_usage(
  p_club_id uuid default null,
  p_now timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v_clubs int := 0;
  v_alerts int := 0;
  v_sum_bytes bigint;
  v_sum_files int;
  v_old_last int;
  v_pct numeric;
  v_alert int;
  v_admin uuid;
  v_t int;
begin
  for r in
    select club_id, quota_bytes, reserved_bytes, last_alert_pct
    from public.storage_usage
    where p_club_id is null or club_id = p_club_id
    order by club_id
    for update
  loop
    select
      coalesce(sum(m.total_bytes), 0)::bigint,
      count(m.id)::int
    into v_sum_bytes, v_sum_files
    from public.media m
    where m.club_id = r.club_id
      and m.status = 'ready'
      and m.deleted_at is null;

    v_old_last := r.last_alert_pct;
    if r.quota_bytes > 0 then
      v_pct := ((v_sum_bytes + r.reserved_bytes)::numeric / r.quota_bytes) * 100;
    else
      v_pct := case when (v_sum_bytes + r.reserved_bytes) > 0 then 100 else 0 end;
    end if;

    v_alert := null;
    foreach v_t in array array[80, 95, 100]
    loop
      if v_pct >= v_t and v_old_last < v_t then
        v_alert := v_t;
        exit;
      end if;
    end loop;

    update public.storage_usage
    set
      used_bytes = v_sum_bytes,
      file_count = v_sum_files,
      last_alert_pct = coalesce(v_alert, public.storage_alert_floor(v_pct)),
      reconciled_at = p_now
    where club_id = r.club_id;

    if v_alert is not null then
      for v_admin in
        select cm.user_id
        from public.club_members cm
        where cm.club_id = r.club_id
          and cm.status = 'active'
          and cm.role in ('owner', 'admin')
      loop
        perform public.enqueue_notification(
          v_admin,
          r.club_id,
          'storage.threshold',
          'notif.storage.threshold.title',
          'notif.storage.threshold.body',
          jsonb_build_object('pct', v_alert),
          '/storage',
          'storage.threshold:' || r.club_id::text || ':' || v_alert::text,
          p_now
        );
        v_alerts := v_alerts + 1;
      end loop;
    end if;

    v_clubs := v_clubs + 1;
  end loop;

  return jsonb_build_object(
    'clubs', v_clubs,
    'alerts_enqueued', v_alerts,
    'at', p_now
  );
end;
$$;

comment on function public.reconcile_club_storage_usage(uuid, timestamptz) is
  'ready media 합계로 used_bytes 대사·임계 알림 (FR-G10·G13). service_role 전용';

revoke all on function public.reconcile_club_storage_usage(uuid, timestamptz)
  from public, anon, authenticated;
grant execute on function public.reconcile_club_storage_usage(uuid, timestamptz) to service_role;

-- ══════════════════════════════════════════════════════════════
-- 6. 원가 일일 집계 (05:00 KST, NFR-11)
-- ══════════════════════════════════════════════════════════════

create or replace function public.aggregate_admin_cost_daily(
  p_day date default null,
  p_now timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_day date := coalesce(
    p_day,
    (p_now at time zone 'Asia/Seoul')::date
  );
  v_n int := 0;
  r record;
  v_micros bigint;
begin
  for r in
    select club_id, used_bytes, file_count
    from public.storage_usage
  loop
    -- $0.015 / GiB / month / 30 → USD micros
    v_micros := greatest(
      0,
      round((r.used_bytes::numeric / (1024::numeric ^ 3)) * 0.015 / 30 * 1000000)::bigint
    );
    insert into public.admin_cost_daily (
      day, club_id, storage_bytes, estimated_usd_micros, file_count
    ) values (
      v_day, r.club_id, r.used_bytes, v_micros, r.file_count
    )
    on conflict (day, club_id) do update set
      storage_bytes = excluded.storage_bytes,
      estimated_usd_micros = excluded.estimated_usd_micros,
      file_count = excluded.file_count;
    v_n := v_n + 1;
  end loop;

  return jsonb_build_object('day', v_day, 'clubs', v_n);
end;
$$;

comment on function public.aggregate_admin_cost_daily(date, timestamptz) is
  '클럽별 일일 스토리지 원가 upsert (NFR-11). service_role 전용';

revoke all on function public.aggregate_admin_cost_daily(date, timestamptz)
  from public, anon, authenticated;
grant execute on function public.aggregate_admin_cost_daily(date, timestamptz) to service_role;

-- ══════════════════════════════════════════════════════════════
-- 7. pg_cron → Edge storage-reconcile (04:00 KST = 19:00 UTC)
-- vault: storage_reconcile_url, storage_reconcile_bearer
-- ══════════════════════════════════════════════════════════════

create or replace function public.invoke_storage_reconcile()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_url text;
  v_bearer text;
  v_headers jsonb;
begin
  begin
    select ds.decrypted_secret into v_url
    from vault.decrypted_secrets ds
    where ds.name = 'storage_reconcile_url'
    limit 1;
    select ds.decrypted_secret into v_bearer
    from vault.decrypted_secrets ds
    where ds.name = 'storage_reconcile_bearer'
    limit 1;
  exception
    when undefined_table then return;
    when undefined_object then return;
    when others then return;
  end;

  if v_url is null or length(trim(v_url)) = 0 then
    return;
  end if;
  if v_bearer is null or length(trim(v_bearer)) = 0 then
    return;
  end if;

  v_headers := jsonb_build_object(
    'Content-Type', 'application/json',
    'Authorization', 'Bearer ' || v_bearer
  );

  begin
    perform net.http_post(
      url := v_url,
      headers := v_headers,
      body := '{}'::jsonb
    );
  exception
    when undefined_function then return;
    when undefined_object then return;
    when others then return;
  end;
end;
$$;

comment on function public.invoke_storage_reconcile() is
  'pg_cron → Edge storage-reconcile. vault 없으면 no-op. service_role 전용';

revoke all on function public.invoke_storage_reconcile() from public, anon, authenticated;
grant execute on function public.invoke_storage_reconcile() to service_role;

do $cron$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    begin
      perform cron.unschedule(j.jobid)
      from cron.job j
      where j.jobname in (
        'storage-reconcile-daily-0400-kst',
        'admin-cost-daily-0500-kst'
      );
    exception
      when others then null;
    end;
    -- 04:00 KST = 19:00 UTC
    perform cron.schedule(
      'storage-reconcile-daily-0400-kst',
      '0 19 * * *',
      $job$select public.invoke_storage_reconcile()$job$
    );
    -- 05:00 KST = 20:00 UTC — DB 원가 집계만
    perform cron.schedule(
      'admin-cost-daily-0500-kst',
      '0 20 * * *',
      $job$select public.aggregate_admin_cost_daily()$job$
    );
  end if;
exception
  when others then null;
end;
$cron$;

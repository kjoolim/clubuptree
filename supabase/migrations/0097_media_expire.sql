-- T-071: 업로드 예약 만료 정리 (03 §4.5 step 6, TC-DB-MD-02)
-- migration 0097 (main 0096+1)
-- expire_upload_reservations: service_role 전용. 만료 예약의 reserved_bytes 복구 + reserved media 삭제.
-- media_edge_idempotency: Edge media-upload-init Idempotency-Key 응답 캐시 (P6).

-- ══════════════════════════════════════════════════════════════
-- 1. 멱등 캐시 (Edge 전용)
-- ══════════════════════════════════════════════════════════════

create table public.media_edge_idempotency (
  user_id uuid not null references public.profiles on delete cascade,
  scope text not null check (char_length(scope) between 1 and 64),
  key uuid not null,
  response jsonb not null,
  created_at timestamptz not null default now(),
  primary key (user_id, scope, key)
);
comment on table public.media_edge_idempotency is
  'Edge media-* Idempotency-Key 응답 캐시 (05 §1.2). 클라이언트 접근 없음';

alter table public.media_edge_idempotency enable row level security;
-- P6: 정책 없음

revoke all on table public.media_edge_idempotency from public, anon, authenticated;
grant all on table public.media_edge_idempotency to service_role;

-- ══════════════════════════════════════════════════════════════
-- 2. 예약 만료 정리 (TC-DB-MD-02)
-- ══════════════════════════════════════════════════════════════

create or replace function public.expire_upload_reservations(
  p_now timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v_expired int := 0;
  v_bytes bigint := 0;
  v_media_deleted int := 0;
  v_del int;
begin
  for r in
    select ur.id, ur.club_id, ur.bytes
    from public.upload_reservations ur
    where ur.completed_at is null
      and ur.expires_at < p_now
    order by ur.expires_at
    for update of ur skip locked
  loop
    -- reserved media 제거 (고아 메타 정리; R2 객체는 reconcile/T-073)
    delete from public.media m
    where m.reservation_id = r.id
      and m.status = 'reserved';
    get diagnostics v_del = row_count;
    v_media_deleted := v_media_deleted + v_del;

    -- 용량 예약 복구 (행 잠금)
    update public.storage_usage su
    set reserved_bytes = greatest(0, su.reserved_bytes - r.bytes)
    where su.club_id = r.club_id;

    delete from public.upload_reservations where id = r.id;

    v_expired := v_expired + 1;
    v_bytes := v_bytes + r.bytes;
  end loop;

  return jsonb_build_object(
    'expired', v_expired,
    'bytes_released', v_bytes,
    'media_deleted', v_media_deleted
  );
end;
$$;

comment on function public.expire_upload_reservations(timestamptz) is
  '만료된 upload_reservations 정리·reserved_bytes 복구 (03 §4.5, T-071). cron 10분';

revoke all on function public.expire_upload_reservations(timestamptz) from public, anon, authenticated;
grant execute on function public.expire_upload_reservations(timestamptz) to service_role;

do $cron$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    begin
      perform cron.unschedule(j.jobid)
      from cron.job j
      where j.jobname = 'expire-upload-reservations-every-10m';
    exception
      when others then null;
    end;
    perform cron.schedule(
      'expire-upload-reservations-every-10m',
      '*/10 * * * *',
      $job$select public.expire_upload_reservations()$job$
    );
  end if;
exception
  when others then null;
end;
$cron$;

-- ══════════════════════════════════════════════════════════════
-- 3. storage_usage 갱신 (Edge 전용, 행 잠금)
-- ══════════════════════════════════════════════════════════════

create or replace function public.media_bump_reserved(
  p_club_id uuid,
  p_bytes bigint
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.storage_usage%rowtype;
begin
  if p_bytes is null or p_bytes <= 0 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  select * into v from public.storage_usage where club_id = p_club_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  if v.used_bytes + v.reserved_bytes + p_bytes > v.quota_bytes then
    raise exception 'QUOTA_EXCEEDED' using errcode = 'P0001';
  end if;
  update public.storage_usage
  set reserved_bytes = reserved_bytes + p_bytes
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

create or replace function public.media_settle_upload(
  p_club_id uuid,
  p_release_reserved bigint,
  p_add_used bigint,
  p_add_files int
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.storage_usage%rowtype;
begin
  select * into v from public.storage_usage where club_id = p_club_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  update public.storage_usage
  set
    reserved_bytes = greatest(0, reserved_bytes - greatest(coalesce(p_release_reserved, 0), 0)),
    used_bytes = used_bytes + greatest(coalesce(p_add_used, 0), 0),
    file_count = greatest(0, file_count + coalesce(p_add_files, 0))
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
  return jsonb_build_object(
    'used_bytes', v.used_bytes,
    'reserved_bytes', v.reserved_bytes,
    'quota_bytes', v.quota_bytes,
    'file_count', v.file_count,
    'last_alert_pct', v.last_alert_pct
  );
end;
$$;

revoke all on function public.media_bump_reserved(uuid, bigint) from public, anon, authenticated;
revoke all on function public.media_settle_upload(uuid, bigint, bigint, int) from public, anon, authenticated;
revoke all on function public.media_deduct_usage(uuid, bigint, int) from public, anon, authenticated;
grant execute on function public.media_bump_reserved(uuid, bigint) to service_role;
grant execute on function public.media_settle_upload(uuid, bigint, bigint, int) to service_role;
grant execute on function public.media_deduct_usage(uuid, bigint, int) to service_role;

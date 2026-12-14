-- T-075: 미디어 신고·숨김 (FR-G07, SCR-421, 04 §10 media_reports, 05 comment 패턴)
-- 신고 RPC, 운영진 숨김/해제, 신고 목록(신고자 포함), 사유 enum, 알림
-- migration 0101 (main 0100+1) — 올리기 직전 main 마지막 번호 재확인

-- ══════════════════════════════════════════════════════════════
-- 1. 사유 enum + media_reports 정리 (쓰기 RPC 전용)
-- ══════════════════════════════════════════════════════════════

do $$
begin
  if not exists (
    select 1 from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'media_report_reason'
  ) then
    create type public.media_report_reason as enum (
      'inappropriate',
      'spam',
      'harassment',
      'privacy',
      'other'
    );
  end if;
end;
$$;

comment on type public.media_report_reason is
  '미디어 신고 사유 (FR-G07). inappropriate/spam/harassment/privacy/other';

-- 기존 자유 텍스트 → enum (시드·테스트 잔여 행 포함)
alter table public.media_reports
  drop constraint if exists media_reports_reason_check;

alter table public.media_reports
  alter column reason drop default;

alter table public.media_reports
  alter column reason type public.media_report_reason
  using (
    case
      when reason in (
        'inappropriate', 'spam', 'harassment', 'privacy', 'other'
      ) then reason::public.media_report_reason
      else 'other'::public.media_report_reason
    end
  );

alter table public.media_reports
  alter column reason set default 'other'::public.media_report_reason;

-- 동일 회원·동일 미디어 중복 신고 방지
create unique index if not exists media_reports_media_reporter_uidx
  on public.media_reports (media_id, reporter);

-- 직접 INSERT 제거 → RPC만
drop policy if exists media_reports_insert on public.media_reports;

-- 신고자 식별: 운영진만 SELECT (작성자·일반 회원·신고자 본인 직접 조회 불가)
drop policy if exists media_reports_select on public.media_reports;

create policy media_reports_select_admin on public.media_reports
  for select to authenticated
  using (
    exists (
      select 1 from public.media m
      where m.id = media_id and public.is_club_admin(m.club_id)
    )
  );

revoke all on table public.media_reports from public, anon, authenticated;
grant select on table public.media_reports to authenticated;
grant all on table public.media_reports to service_role;

-- ══════════════════════════════════════════════════════════════
-- 2. 미디어 가시성 헬퍼 (신고 자격: RLS와 동일하게 ready + 앨범 범위)
-- ══════════════════════════════════════════════════════════════

create or replace function public.can_view_ready_media(p_media_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v public.media%rowtype;
begin
  if auth.uid() is null then
    return false;
  end if;
  select * into v from public.media where id = p_media_id;
  if not found then
    return false;
  end if;
  if v.status <> 'ready' then
    return false;
  end if;
  if not public.is_club_member(v.club_id) then
    return false;
  end if;
  if v.album_id is null then
    return true;
  end if;
  return exists (
    select 1 from public.albums a
    where a.id = v.album_id
      and (a.visibility = 'members' or public.is_club_admin(v.club_id))
  );
end;
$$;

comment on function public.can_view_ready_media(uuid) is
  'ready 미디어를 호출자가 볼 수 있는지 (앨범 공개범위 포함). T-075 신고 자격';

revoke all on function public.can_view_ready_media(uuid) from public, anon, authenticated;
grant execute on function public.can_view_ready_media(uuid) to authenticated, service_role;

-- ══════════════════════════════════════════════════════════════
-- 3. report_media — 회원 신고 (중복 무시, 자기 미디어 거부)
-- ══════════════════════════════════════════════════════════════

create or replace function public.report_media(
  p_media_id uuid,
  p_reason public.media_report_reason
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v public.media%rowtype;
  v_admin uuid;
  v_inserted boolean := false;
begin
  if v_uid is null then
    raise exception 'UNAUTHENTICATED' using errcode = '28000';
  end if;
  if p_media_id is null or p_reason is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select * into v from public.media where id = p_media_id;
  if not found or v.status = 'deleted' then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;

  if not public.can_view_ready_media(p_media_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  if v.uploader_id = v_uid then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  insert into public.media_reports (media_id, reporter, reason, status)
  values (p_media_id, v_uid, p_reason, 'open')
  on conflict (media_id, reporter) do nothing
  returning true into v_inserted;

  v_inserted := coalesce(v_inserted, false);

  if v_inserted then
    for v_admin in
      select cm.user_id
      from public.club_members cm
      where cm.club_id = v.club_id
        and cm.status = 'active'
        and cm.role in ('owner', 'admin')
    loop
      perform public.enqueue_notification(
        v_admin,
        v.club_id,
        'media.reported',
        'notif.media.reported.title',
        'notif.media.reported.body',
        jsonb_build_object('media_id', p_media_id, 'reason', p_reason::text),
        '/media/' || p_media_id::text,
        'media.reported:' || p_media_id::text,
        now()
      );
    end loop;
  end if;

  return jsonb_build_object(
    'media_id', p_media_id,
    'created', v_inserted
  );
end;
$$;

comment on function public.report_media(uuid, public.media_report_reason) is
  '미디어 신고 (FR-G07). 중복은 무시, 자기 미디어·비가시 미디어 거부. 운영진 알림';

revoke all on function public.report_media(uuid, public.media_report_reason)
  from public, anon, authenticated;
grant execute on function public.report_media(uuid, public.media_report_reason)
  to authenticated;

-- ══════════════════════════════════════════════════════════════
-- 4. hide_media / unhide_media — 운영진
-- ══════════════════════════════════════════════════════════════

create or replace function public.hide_media(p_media_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v public.media%rowtype;
begin
  if v_uid is null then
    raise exception 'UNAUTHENTICATED' using errcode = '28000';
  end if;
  if p_media_id is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select * into v from public.media where id = p_media_id for update;
  if not found or v.status = 'deleted' then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  if not public.is_club_admin(v.club_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v.status = 'hidden' then
    return;
  end if;
  if v.status <> 'ready' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  update public.media
  set status = 'hidden'
  where id = p_media_id;

  update public.media_reports
  set status = 'hidden'
  where media_id = p_media_id and status = 'open';

  -- 커버가 숨겨지면 앨범 커버 해제 (ready 검증 트리거 대비)
  update public.albums
  set cover_media_id = null
  where cover_media_id = p_media_id;

  insert into public.audit_logs (club_id, actor_id, action, target, before, after)
  values (
    v.club_id,
    v_uid,
    'media.hide',
    p_media_id::text,
    jsonb_build_object('status', v.status),
    jsonb_build_object('status', 'hidden')
  );
end;
$$;

comment on function public.hide_media(uuid) is
  '운영진 미디어 숨김 (FR-G07). open 신고 → hidden, 앨범 커버 해제';

revoke all on function public.hide_media(uuid) from public, anon, authenticated;
grant execute on function public.hide_media(uuid) to authenticated;

create or replace function public.unhide_media(p_media_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v public.media%rowtype;
begin
  if v_uid is null then
    raise exception 'UNAUTHENTICATED' using errcode = '28000';
  end if;
  if p_media_id is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select * into v from public.media where id = p_media_id for update;
  if not found or v.status = 'deleted' then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  if not public.is_club_admin(v.club_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v.status = 'ready' then
    return;
  end if;
  if v.status <> 'hidden' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  update public.media
  set status = 'ready'
  where id = p_media_id;

  insert into public.audit_logs (club_id, actor_id, action, target, before, after)
  values (
    v.club_id,
    v_uid,
    'media.unhide',
    p_media_id::text,
    jsonb_build_object('status', 'hidden'),
    jsonb_build_object('status', 'ready')
  );
end;
$$;

comment on function public.unhide_media(uuid) is
  '운영진 미디어 숨김 해제 (FR-G07). status hidden → ready';

revoke all on function public.unhide_media(uuid) from public, anon, authenticated;
grant execute on function public.unhide_media(uuid) to authenticated;

-- ══════════════════════════════════════════════════════════════
-- 5. list_media_reports / dismiss_media_report
-- ══════════════════════════════════════════════════════════════

create or replace function public.list_media_reports(
  p_club_id uuid,
  p_status text default 'open',
  p_limit int default 50
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_limit int := least(greatest(coalesce(p_limit, 50), 1), 100);
  v_status text := coalesce(nullif(trim(p_status), ''), 'open');
begin
  if v_uid is null then
    raise exception 'UNAUTHENTICATED' using errcode = '28000';
  end if;
  if p_club_id is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_status not in ('open', 'hidden', 'dismissed', 'removed') then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  return coalesce(
    (
      select jsonb_agg(to_jsonb(x) order by x.created_at desc)
      from (
        select
          r.id,
          r.media_id,
          r.reporter,
          r.reason::text as reason,
          r.status,
          r.created_at,
          m.uploader_id,
          m.album_id,
          m.kind::text as kind,
          m.status::text as media_status
        from public.media_reports r
        join public.media m on m.id = r.media_id
        where m.club_id = p_club_id
          and r.status = v_status
        order by r.created_at desc
        limit v_limit
      ) x
    ),
    '[]'::jsonb
  );
end;
$$;

comment on function public.list_media_reports(uuid, text, int) is
  '운영진 미디어 신고 목록 (신고자 포함). FR-G07 P7';

revoke all on function public.list_media_reports(uuid, text, int)
  from public, anon, authenticated;
grant execute on function public.list_media_reports(uuid, text, int) to authenticated;

create or replace function public.dismiss_media_report(p_report_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v public.media_reports%rowtype;
  v_club uuid;
begin
  if v_uid is null then
    raise exception 'UNAUTHENTICATED' using errcode = '28000';
  end if;
  if p_report_id is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select r.* into v from public.media_reports r where r.id = p_report_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;

  select m.club_id into v_club from public.media m where m.id = v.media_id;
  if v_club is null or not public.is_club_admin(v_club) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  if v.status <> 'open' then
    return;
  end if;

  update public.media_reports
  set status = 'dismissed'
  where id = p_report_id;

  insert into public.audit_logs (club_id, actor_id, action, target, before, after)
  values (
    v_club,
    v_uid,
    'media.report_dismiss',
    p_report_id::text,
    jsonb_build_object('status', 'open', 'media_id', v.media_id),
    jsonb_build_object('status', 'dismissed')
  );
end;
$$;

comment on function public.dismiss_media_report(uuid) is
  '운영진 신고 기각 (FR-G07). open → dismissed';

revoke all on function public.dismiss_media_report(uuid) from public, anon, authenticated;
grant execute on function public.dismiss_media_report(uuid) to authenticated;

-- service_role: 삭제 시 신고 상태 removed (Edge media-delete 확장)
create or replace function public.mark_media_reports_removed(p_media_ids uuid[])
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
  update public.media_reports
  set status = 'removed'
  where media_id = any (p_media_ids)
    and status in ('open', 'hidden')
  ;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

comment on function public.mark_media_reports_removed(uuid[]) is
  '미디어 삭제 시 관련 신고 removed (service_role / Edge media-delete)';

revoke all on function public.mark_media_reports_removed(uuid[])
  from public, anon, authenticated;
grant execute on function public.mark_media_reports_removed(uuid[]) to service_role;

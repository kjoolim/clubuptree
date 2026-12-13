-- T-090: 계정 삭제·익명화·내보내기 (NFR-04, SCR-506, FR-A00 ⑤)
-- · account_deletions: 요청·7일 유예·완료/취소
-- · 즉시: 표시 익명화·클럽 나가기·푸시/알림/초대/명부 토큰 정리
-- · 7일 뒤 Edge account-delete-worker → finalize + auth 삭제
-- · 시각은 app.now(없으면 now)로 주입 가능 (AGENTS 4장)

-- ---------------------------------------------------------------------------
-- 시각 주입 (테스트·워커). 기존 함수와 충돌 없음.
-- ---------------------------------------------------------------------------
create or replace function public.app_now()
returns timestamptz
language sql
stable
as $$
  select coalesce(
    nullif(current_setting('app.now', true), '')::timestamptz,
    now()
  );
$$;

revoke all on function public.app_now() from public, anon, authenticated;
grant execute on function public.app_now() to authenticated, service_role;

-- 탈퇴 표시용 닉네임 (profiles.nickname NOT NULL·길이 제한 충족). 화면 i18n은 deleted_at/pending으로도 판별.
create or replace function public.withdrawn_member_label()
returns text
language sql
immutable
as $$
  select '탈퇴한 회원'::text;
$$;

revoke all on function public.withdrawn_member_label() from public, anon, authenticated;
grant execute on function public.withdrawn_member_label() to authenticated, service_role;

-- 프로필이 auth.users 삭제와 함께 지워지면 경기·출석 FK가 막히므로,
-- 탈퇴 후에는 profiles 행(익명)만 남기고 auth 사용자는 지울 수 있게 FK를 제거한다.
alter table public.profiles drop constraint if exists profiles_id_fkey;

-- ---------------------------------------------------------------------------
-- account_deletions
-- ---------------------------------------------------------------------------
create table public.account_deletions (
  user_id uuid primary key references public.profiles,
  requested_at timestamptz not null,
  scheduled_at timestamptz not null,
  cancelled_at timestamptz,
  completed_at timestamptz,
  reason text,
  -- 취소 복원용(닉네임·아바타·멤버십). 클라이언트 grant 없음.
  snapshot jsonb not null default '{}'::jsonb,
  delete_solo_clubs boolean not null default false,
  last_error text,
  attempt_count int not null default 0,
  constraint account_deletions_cancel_or_complete check (
    cancelled_at is null or completed_at is null
  )
);

create index account_deletions_due_idx
  on public.account_deletions (scheduled_at)
  where cancelled_at is null and completed_at is null;

alter table public.account_deletions enable row level security;

revoke all on public.account_deletions from public, anon, authenticated;
grant select on public.account_deletions to authenticated;
grant select, insert, update, delete on public.account_deletions to service_role;

-- 본인 읽기만 (쓰기는 RPC)
create policy account_deletions_select_own on public.account_deletions
  for select to authenticated
  using (user_id = auth.uid());

-- 내보내기 호출 기록 (하루 3회)
create table public.account_export_events (
  id bigserial primary key,
  user_id uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null
);

create index account_export_events_user_day_idx
  on public.account_export_events (user_id, created_at desc);

alter table public.account_export_events enable row level security;
revoke all on public.account_export_events from public, anon, authenticated;
grant select, insert on public.account_export_events to service_role;
-- RPC security definer가 기록. 클라이언트 직접 접근 없음.

-- 명부 병합 대상에 새 profiles FK 열 추가 (TC-DB-RS-04)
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
    ('notifications', 'user_id'),
    ('dues_items', 'created_by'),
    ('dues_payments', 'user_id'),
    ('dues_payments', 'marked_by'),
    ('sponsorships', 'sponsor_user_id'),
    ('sponsorships', 'recorded_by'),
    ('team_sheets', 'created_by'),
    ('team_sheets', 'updated_by'),
    ('team_slots', 'user_id'),
    ('matches', 'entered_by'),
    ('match_participants', 'user_id'),
    ('match_confirmations', 'user_id'),
    ('match_disputes', 'opened_by'),
    ('match_disputes', 'resolved_by'),
    ('player_ratings', 'user_id'),
    ('golf_scores', 'user_id'),
    ('saved_group_constraints', 'created_by'),
    ('handicap_policies', 'updated_by'),
    ('member_fixed_handicaps', 'user_id'),
    ('member_fixed_handicaps', 'set_by'),
    ('handicap_snapshots', 'user_id'),
    ('handicap_snapshots', 'overridden_by'),
    ('award_grants', 'user_id'),
    ('award_grants', 'granted_by'),
    ('event_series', 'created_by'),
    ('golf_venues', 'created_by'),
    ('golf_venue_courses', 'created_by'),
    ('golf_course_suggestions', 'created_by'),
    ('account_deletions', 'user_id'),
    ('account_export_events', 'user_id')
$$;
revoke execute on function public.merge_member_reference_targets() from public, anon, authenticated;

-- account_deletions.user_id 는 PK → composite-key 특수처리 (TC-DB-RS / 0029 가드)
create or replace function public.merge_member_composite_key_targets()
returns table(table_name text, column_name text)
language sql
immutable
as $$
  values
    ('club_members', 'user_id'),
    ('term_officers', 'user_id'),
    ('member_private', 'user_id'),
    ('event_facilitators', 'user_id'),
    ('event_rsvps', 'user_id'),
    ('attendance', 'user_id'),
    ('no_shows', 'user_id'),
    ('notice_reads', 'user_id'),
    ('notification_prefs', 'user_id'),
    ('dues_payments', 'user_id'),
    ('profiles', 'merged_into'),
    ('team_slots', 'user_id'),
    ('match_participants', 'user_id'),
    ('match_confirmations', 'user_id'),
    ('player_ratings', 'user_id'),
    ('golf_scores', 'user_id'),
    ('member_fixed_handicaps', 'user_id'),
    ('handicap_snapshots', 'user_id'),
    ('account_deletions', 'user_id')
$$;
revoke execute on function public.merge_member_composite_key_targets() from public, anon, authenticated;

create or replace function public.merge_member_references(
  p_from uuid,
  p_to uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
begin
  if p_from is null or p_to is null or p_from = p_to then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  for r in select * from public.merge_member_reference_targets() loop
    if r.table_name = 'club_members' and r.column_name = 'user_id' then
      update public.club_members f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.club_members t where t.club_id = f.club_id and t.user_id = p_to);
      delete from public.club_members where user_id = p_from;
    elsif r.table_name = 'term_officers' and r.column_name = 'user_id' then
      update public.term_officers f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.term_officers t where t.term_id = f.term_id and t.user_id = p_to);
      delete from public.term_officers where user_id = p_from;
    elsif r.table_name = 'member_private' and r.column_name = 'user_id' then
      update public.member_private f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.member_private t where t.club_id = f.club_id and t.user_id = p_to);
      delete from public.member_private where user_id = p_from;
    elsif r.table_name = 'member_fixed_handicaps' and r.column_name = 'user_id' then
      update public.member_fixed_handicaps f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.member_fixed_handicaps t where t.club_id = f.club_id and t.user_id = p_to);
      delete from public.member_fixed_handicaps where user_id = p_from;
    elsif r.table_name = 'handicap_snapshots' and r.column_name = 'user_id' then
      update public.handicap_snapshots f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.handicap_snapshots t where t.event_id = f.event_id and t.user_id = p_to);
      delete from public.handicap_snapshots where user_id = p_from;
    elsif r.table_name = 'award_grants' and r.column_name = 'user_id' then
      update public.award_grants f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.award_grants t
        where t.event_id is not distinct from f.event_id
          and t.award_type_id = f.award_type_id
          and t.user_id = p_to
          and t.status = 'granted');
      delete from public.award_grants where user_id = p_from;
    elsif r.table_name = 'event_facilitators' and r.column_name = 'user_id' then
      update public.event_facilitators f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.event_facilitators t where t.event_id = f.event_id and t.user_id = p_to);
      delete from public.event_facilitators where user_id = p_from;
    elsif r.table_name = 'event_rsvps' and r.column_name = 'user_id' then
      update public.event_rsvps f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.event_rsvps t where t.event_id = f.event_id and t.user_id = p_to);
      delete from public.event_rsvps where user_id = p_from;
    elsif r.table_name = 'attendance' and r.column_name = 'user_id' then
      update public.attendance f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.attendance t where t.event_id = f.event_id and t.user_id = p_to);
      delete from public.attendance where user_id = p_from;
    elsif r.table_name = 'no_shows' and r.column_name = 'user_id' then
      update public.no_shows f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.no_shows t where t.event_id = f.event_id and t.user_id = p_to);
      delete from public.no_shows where user_id = p_from;
    elsif r.table_name = 'notice_reads' and r.column_name = 'user_id' then
      update public.notice_reads f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.notice_reads t where t.notice_id = f.notice_id and t.user_id = p_to);
      delete from public.notice_reads where user_id = p_from;
    elsif r.table_name = 'notification_prefs' and r.column_name = 'user_id' then
      delete from public.notification_prefs where user_id = p_from
        and exists (select 1 from public.notification_prefs t where t.user_id = p_to);
      update public.notification_prefs set user_id = p_to where user_id = p_from;
    elsif r.table_name = 'dues_payments' and r.column_name = 'user_id' then
      update public.dues_payments t
      set paid = (t.paid or f.paid),
          paid_at = case
            when (t.paid or f.paid) and not (t.paid and f.paid) then
              case when f.paid then f.paid_at else t.paid_at end
            when t.paid and f.paid then coalesce(t.paid_at, f.paid_at)
            else null end,
          memo = case when f.paid and not t.paid then f.memo when t.paid then t.memo else coalesce(t.memo, f.memo) end,
          marked_by = case when f.paid and not t.paid then f.marked_by when t.paid then t.marked_by else coalesce(t.marked_by, f.marked_by) end
      from public.dues_payments f
      where f.user_id = p_from and t.user_id = p_to and t.item_id = f.item_id;
      delete from public.dues_payments f using public.dues_payments t
      where f.user_id = p_from and t.user_id = p_to and t.item_id = f.item_id;
      update public.dues_payments set user_id = p_to where user_id = p_from;
    elsif r.table_name = 'team_slots' and r.column_name = 'user_id' then
      update public.team_slots f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.team_slots t where t.sheet_id = f.sheet_id and t.user_id = p_to);
      delete from public.team_slots where user_id = p_from;
    elsif r.table_name = 'match_participants' and r.column_name = 'user_id' then
      update public.match_participants f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.match_participants t where t.match_id = f.match_id and t.user_id = p_to);
      delete from public.match_participants where user_id = p_from;
    elsif r.table_name = 'golf_scores' and r.column_name = 'user_id' then
      update public.golf_scores f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.golf_scores t where t.match_id = f.match_id and t.user_id = p_to);
      delete from public.golf_scores where user_id = p_from;
    elsif r.table_name = 'match_confirmations' and r.column_name = 'user_id' then
      update public.match_confirmations f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.match_confirmations t where t.match_id = f.match_id and t.user_id = p_to);
      delete from public.match_confirmations where user_id = p_from;
    elsif r.table_name = 'player_ratings' and r.column_name = 'user_id' then
      delete from public.player_ratings f
      where f.user_id = p_from
        and exists (
          select 1 from public.player_ratings t
          where t.club_id = f.club_id and t.user_id = p_to and t.metric = f.metric
        );
      update public.player_ratings set user_id = p_to where user_id = p_from;
    elsif r.table_name = 'profiles' and r.column_name = 'merged_into' then
      update public.profiles set merged_into = p_to where merged_into = p_from;
    elsif r.table_name = 'account_deletions' and r.column_name = 'user_id' then
      delete from public.account_deletions where user_id = p_from
        and exists (select 1 from public.account_deletions t where t.user_id = p_to);
      update public.account_deletions set user_id = p_to where user_id = p_from;
    else
      execute format(
        'update public.%I set %I = $1 where %I = $2',
        r.table_name, r.column_name, r.column_name
      ) using p_to, p_from;
    end if;
  end loop;

  update public.profiles
  set merged_into = p_to,
      is_placeholder = false,
      deleted_at = coalesce(deleted_at, now())
  where id = p_from;
end;
$$;

revoke execute on function public.merge_member_references(uuid, uuid) from public, anon, authenticated;
grant execute on function public.merge_member_references(uuid, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 내부 헬퍼
-- ---------------------------------------------------------------------------
create or replace function public.account_deletion_owner_clubs(p_user uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'club_id', c.id,
      'name', c.name,
      'solo', (
        (select count(*)::int from public.club_members m
         where m.club_id = c.id and m.status = 'active') = 1
      )
    )
    order by c.name
  ), '[]'::jsonb)
  from public.clubs c
  join public.club_members cm
    on cm.club_id = c.id and cm.user_id = p_user and cm.status = 'active' and cm.role = 'owner';
$$;

revoke all on function public.account_deletion_owner_clubs(uuid) from public, anon, authenticated;
grant execute on function public.account_deletion_owner_clubs(uuid) to service_role;

create or replace function public.revoke_user_sessions(p_user uuid)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  -- GoTrue 세션·리프레시 토큰 제거 (스키마/타입 차이면 무시)
  -- refresh_tokens.user_id 는 varchar, sessions.user_id 는 uuid
  begin
    delete from auth.refresh_tokens where user_id = p_user::text;
  exception
    when undefined_table then null;
    when undefined_column then null;
    when others then null;
  end;
  begin
    delete from auth.sessions where user_id = p_user;
  exception
    when undefined_table then null;
    when undefined_column then null;
    when others then null;
  end;
end;
$$;

revoke all on function public.revoke_user_sessions(uuid) from public, anon, authenticated;
grant execute on function public.revoke_user_sessions(uuid) to service_role;

-- 즉시 적용: 표시 익명화 + 멤버십 left + 푸시/알림/초대/명부 토큰
create or replace function public.apply_account_deletion_immediate(
  p_user uuid,
  p_now timestamptz,
  p_delete_solo_clubs boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_snap jsonb;
begin
  select jsonb_build_object(
    'nickname', p.nickname,
    'avatar_path', p.avatar_path,
    'locale', p.locale,
    'timezone', p.timezone,
    'distance_unit', p.distance_unit,
    'memberships', coalesce((
      select jsonb_agg(jsonb_build_object(
        'club_id', m.club_id,
        'role', m.role,
        'status', m.status,
        'display_name', m.display_name,
        'left_at', m.left_at,
        'join_message', m.join_message
      ))
      from public.club_members m
      where m.user_id = p_user
        and m.status in ('active', 'pending')
    ), '[]'::jsonb)
  )
  into v_snap
  from public.profiles p
  where p.id = p_user;

  if v_snap is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;

  -- 혼자뿐인 Owner 클럽은 즉시 지우지 않는다(7일 유예 취소 가능).
  -- delete_solo_clubs 플래그만 저장하고 finalize_account_deletion에서 삭제한다.
  -- 멤버십은 아래에서 left로 바뀌어 목록·접근에서 빠진다.

  -- 프로필 표시 익명화 (deleted_at는 워커 완료 시)
  update public.profiles
  set nickname = public.withdrawn_member_label(),
      avatar_path = null,
      updated_at = p_now
  where id = p_user;

  -- 모든 클럽 멤버십: 나가기 + 표시 이름·가입 메시지 비움
  update public.club_members
  set status = case when status in ('active', 'pending') then 'left' else status end,
      left_at = coalesce(left_at, p_now),
      display_name = null,
      join_message = null
  where user_id = p_user;

  -- 내가 만든 초대 폐기
  update public.invites
  set revoked_at = coalesce(revoked_at, p_now)
  where created_by = p_user and revoked_at is null;

  -- 명부 연결 토큰 (미사용분 삭제, 본인이 placeholder/발급자)
  delete from public.roster_links
  where claimed_at is null
    and (created_by = p_user or placeholder_id = p_user);

  -- 푸시·알림·설정 삭제
  delete from public.push_tokens where user_id = p_user;
  delete from public.notifications where user_id = p_user;
  delete from public.notification_prefs where user_id = p_user;

  -- 세션 무효화
  perform public.revoke_user_sessions(p_user);

  insert into public.audit_logs (club_id, actor_id, action, target, after)
  values (
    null, p_user, 'account.deletion_requested', p_user::text,
    jsonb_build_object('scheduled_from', p_now, 'delete_solo_clubs', p_delete_solo_clubs)
  );

  return v_snap;
end;
$$;

revoke all on function public.apply_account_deletion_immediate(uuid, timestamptz, boolean)
  from public, anon, authenticated;
grant execute on function public.apply_account_deletion_immediate(uuid, timestamptz, boolean)
  to service_role;

-- ---------------------------------------------------------------------------
-- 회원 RPC
-- ---------------------------------------------------------------------------
create or replace function public.request_account_deletion(
  p_reason text default null,
  p_delete_solo_clubs boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_now timestamptz := public.app_now();
  v_owners jsonb;
  v_blocking jsonb;
  v_snap jsonb;
  v_scheduled timestamptz;
begin
  if v_uid is null then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;

  -- 이미 유예 중이면 기존 일정 반환 (멱등)
  if exists (
    select 1 from public.account_deletions d
    where d.user_id = v_uid and d.cancelled_at is null and d.completed_at is null
  ) then
    select jsonb_build_object(
      'scheduled_at', d.scheduled_at,
      'blocked_clubs', '[]'::jsonb
    )
    into v_snap
    from public.account_deletions d
    where d.user_id = v_uid and d.cancelled_at is null and d.completed_at is null;
    return v_snap;
  end if;

  if exists (
    select 1 from public.account_deletions d
    where d.user_id = v_uid and d.completed_at is not null
  ) then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;

  v_owners := public.account_deletion_owner_clubs(v_uid);

  if p_delete_solo_clubs then
    select coalesce(jsonb_agg(x), '[]'::jsonb)
      into v_blocking
    from jsonb_array_elements(v_owners) x
    where coalesce((x ->> 'solo')::boolean, false) = false;
  else
    v_blocking := v_owners;
  end if;

  if jsonb_array_length(v_blocking) > 0 then
    raise exception 'OWNER_TRANSFER_REQUIRED' using
      errcode = 'P0001',
      detail = jsonb_build_object(
        'blocked_clubs', v_blocking,
        'solo_clubs', (
          select coalesce(jsonb_agg(x), '[]'::jsonb)
          from jsonb_array_elements(v_owners) x
          where coalesce((x ->> 'solo')::boolean, false)
        )
      )::text;
  end if;

  v_scheduled := v_now + interval '7 days';
  v_snap := public.apply_account_deletion_immediate(v_uid, v_now, p_delete_solo_clubs);

  insert into public.account_deletions (
    user_id, requested_at, scheduled_at, reason, snapshot, delete_solo_clubs
  ) values (
    v_uid, v_now, v_scheduled, nullif(btrim(coalesce(p_reason, '')), ''), v_snap, p_delete_solo_clubs
  )
  on conflict (user_id) do update
    set requested_at = excluded.requested_at,
        scheduled_at = excluded.scheduled_at,
        cancelled_at = null,
        completed_at = null,
        reason = excluded.reason,
        snapshot = excluded.snapshot,
        delete_solo_clubs = excluded.delete_solo_clubs,
        last_error = null,
        attempt_count = 0;

  return jsonb_build_object(
    'scheduled_at', v_scheduled,
    'blocked_clubs', '[]'::jsonb
  );
end;
$$;

revoke all on function public.request_account_deletion(text, boolean) from public, anon, authenticated;
grant execute on function public.request_account_deletion(text, boolean) to authenticated;

create or replace function public.cancel_account_deletion()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_now timestamptz := public.app_now();
  v_row public.account_deletions%rowtype;
  v_m jsonb;
begin
  if v_uid is null then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;

  select * into v_row from public.account_deletions
  where user_id = v_uid and cancelled_at is null and completed_at is null
  for update;

  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;

  if v_row.scheduled_at <= v_now then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;

  -- 프로필 복원
  update public.profiles
  set nickname = coalesce(nullif(v_row.snapshot ->> 'nickname', ''), public.withdrawn_member_label()),
      avatar_path = v_row.snapshot ->> 'avatar_path',
      locale = coalesce(v_row.snapshot ->> 'locale', locale),
      timezone = coalesce(v_row.snapshot ->> 'timezone', timezone),
      distance_unit = coalesce(v_row.snapshot ->> 'distance_unit', distance_unit),
      deleted_at = null,
      updated_at = v_now
  where id = v_uid;

  -- 멤버십 복원 (스냅샷에 있던 active/pending만)
  for v_m in
    select * from jsonb_array_elements(coalesce(v_row.snapshot -> 'memberships', '[]'::jsonb))
  loop
    -- 클럽이 솔로 삭제로 없어졌으면 건너뜀
    if not exists (select 1 from public.clubs where id = (v_m ->> 'club_id')::uuid) then
      continue;
    end if;
    update public.club_members
    set status = (v_m ->> 'status')::public.member_status,
        role = (v_m ->> 'role')::public.club_role,
        display_name = nullif(v_m ->> 'display_name', ''),
        join_message = nullif(v_m ->> 'join_message', ''),
        left_at = case
          when (v_m ->> 'status') in ('active', 'pending') then null
          else left_at
        end
    where club_id = (v_m ->> 'club_id')::uuid and user_id = v_uid;
  end loop;

  update public.account_deletions
  set cancelled_at = v_now, last_error = null
  where user_id = v_uid;

  insert into public.audit_logs (club_id, actor_id, action, target, after)
  values (null, v_uid, 'account.deletion_cancelled', v_uid::text, jsonb_build_object('at', v_now));
end;
$$;

revoke all on function public.cancel_account_deletion() from public, anon, authenticated;
grant execute on function public.cancel_account_deletion() to authenticated;

create or replace function public.get_account_deletion_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.account_deletions%rowtype;
begin
  if v_uid is null then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;

  select * into v_row from public.account_deletions where user_id = v_uid;
  if not found then
    return jsonb_build_object('status', 'none', 'scheduled_at', null);
  end if;
  if v_row.completed_at is not null then
    return jsonb_build_object('status', 'done', 'scheduled_at', v_row.scheduled_at);
  end if;
  if v_row.cancelled_at is not null then
    return jsonb_build_object('status', 'none', 'scheduled_at', null);
  end if;
  return jsonb_build_object('status', 'pending', 'scheduled_at', v_row.scheduled_at);
end;
$$;

revoke all on function public.get_account_deletion_status() from public, anon, authenticated;
grant execute on function public.get_account_deletion_status() to authenticated;

-- ---------------------------------------------------------------------------
-- 워커용 (service_role)
-- ---------------------------------------------------------------------------
create or replace function public.list_due_account_deletions(p_now timestamptz default null)
returns table (user_id uuid, scheduled_at timestamptz, attempt_count int)
language sql
stable
security definer
set search_path = public
as $$
  select d.user_id, d.scheduled_at, d.attempt_count
  from public.account_deletions d
  where d.cancelled_at is null
    and d.completed_at is null
    and d.scheduled_at <= coalesce(p_now, public.app_now())
  order by d.scheduled_at asc
  limit 100;
$$;

revoke all on function public.list_due_account_deletions(timestamptz) from public, anon, authenticated;
grant execute on function public.list_due_account_deletions(timestamptz) to service_role;

create or replace function public.finalize_account_deletion(
  p_user uuid,
  p_now timestamptz default null
)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_now timestamptz := coalesce(p_now, public.app_now());
  v_row public.account_deletions%rowtype;
  v_club uuid;
begin
  select * into v_row from public.account_deletions
  where user_id = p_user and cancelled_at is null and completed_at is null
  for update;

  if not found then
    return; -- 멱등: 없거나 이미 처리됨
  end if;

  if v_row.scheduled_at > v_now then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;

  -- 표시·멤버십 익명화 재적용 (중간에 데이터가 남아 있어도 안전)
  update public.profiles
  set nickname = public.withdrawn_member_label(),
      avatar_path = null,
      deleted_at = coalesce(deleted_at, v_now),
      updated_at = v_now
  where id = p_user;

  update public.club_members
  set status = case when status in ('active', 'pending') then 'left' else status end,
      left_at = coalesce(left_at, v_now),
      display_name = null,
      join_message = null
  where user_id = p_user;

  update public.invites
  set revoked_at = coalesce(revoked_at, v_now)
  where created_by = p_user and revoked_at is null;

  delete from public.roster_links
  where claimed_at is null and (created_by = p_user or placeholder_id = p_user);

  delete from public.push_tokens where user_id = p_user;
  delete from public.notifications where user_id = p_user;
  delete from public.notification_prefs where user_id = p_user;

  -- 혼자뿐인 Owner 클럽 삭제(요청 시 선택한 경우만). 유예 중 다른 회원이 들어오면 남긴다.
  if v_row.delete_solo_clubs then
    for v_club in
      select distinct (m ->> 'club_id')::uuid
      from jsonb_array_elements(coalesce(v_row.snapshot -> 'memberships', '[]'::jsonb)) m
      where coalesce(m ->> 'role', '') = 'owner'
        and exists (select 1 from public.clubs c where c.id = (m ->> 'club_id')::uuid)
        and (
          select count(*)::int
          from public.club_members cm
          where cm.club_id = (m ->> 'club_id')::uuid and cm.status = 'active'
        ) = 0
    loop
      insert into public.audit_logs (club_id, actor_id, action, target, after)
      values (
        v_club, p_user, 'club.delete_with_account', v_club::text,
        jsonb_build_object('reason', 'solo_club_on_account_deletion', 'at', v_now)
      );
      delete from public.clubs where id = v_club;
    end loop;
  end if;

  -- auth 식별·이메일 비우기 (deleteUser 전 보조; Edge가 deleteUser 호출)
  begin
    delete from auth.identities where user_id = p_user;
  exception
    when undefined_table then null;
  end;
  begin
    update auth.users
    set email = null,
        email_confirmed_at = null,
        phone = null,
        raw_user_meta_data = '{}'::jsonb,
        raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('account_deleted', true),
        updated_at = v_now
    where id = p_user;
  exception
    when undefined_table then null;
    when undefined_column then null;
  end;

  perform public.revoke_user_sessions(p_user);

  insert into public.audit_logs (club_id, actor_id, action, target, after)
  values (
    null, p_user, 'account.deletion_finalized', p_user::text,
    jsonb_build_object('at', v_now, 'delete_solo_clubs', v_row.delete_solo_clubs)
  );
end;
$$;

revoke all on function public.finalize_account_deletion(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.finalize_account_deletion(uuid, timestamptz) to service_role;

create or replace function public.mark_account_deletion_completed(
  p_user uuid,
  p_now timestamptz default null,
  p_error text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := coalesce(p_now, public.app_now());
begin
  if p_error is not null then
    update public.account_deletions
    set last_error = left(p_error, 500),
        attempt_count = attempt_count + 1
    where user_id = p_user and completed_at is null and cancelled_at is null;
    return;
  end if;

  update public.account_deletions
  set completed_at = v_now,
      last_error = null
  where user_id = p_user and completed_at is null and cancelled_at is null;

  insert into public.audit_logs (club_id, actor_id, action, target, after)
  values (
    null, p_user, 'account.deletion_completed', p_user::text,
    jsonb_build_object('at', v_now)
  );
end;
$$;

revoke all on function public.mark_account_deletion_completed(uuid, timestamptz, text)
  from public, anon, authenticated;
grant execute on function public.mark_account_deletion_completed(uuid, timestamptz, text)
  to service_role;

-- ---------------------------------------------------------------------------
-- 내보내기 JSON (사진 제외). Edge가 호출 후 서명 URL 발급.
-- ---------------------------------------------------------------------------
create or replace function public.build_account_export(p_user uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := coalesce(p_user, auth.uid());
  v_now timestamptz := public.app_now();
  v_day_start timestamptz;
  v_count int;
  v_out jsonb;
begin
  if v_uid is null then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  -- 회원 본인만 (service_role이 p_user를 넘기면 Edge 경로)
  if auth.uid() is not null and auth.uid() is distinct from v_uid then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  v_day_start := date_trunc('day', v_now at time zone 'Asia/Seoul') at time zone 'Asia/Seoul';
  select count(*)::int into v_count
  from public.account_export_events e
  where e.user_id = v_uid and e.created_at >= v_day_start;

  if v_count >= 3 then
    raise exception 'RATE_LIMITED' using errcode = 'P0001';
  end if;

  insert into public.account_export_events (user_id, created_at) values (v_uid, v_now);

  select jsonb_build_object(
    'exported_at', v_now,
    'profile', (
      select jsonb_build_object(
        'id', p.id,
        'nickname', p.nickname,
        'locale', p.locale,
        'timezone', p.timezone,
        'distance_unit', p.distance_unit,
        'created_at', p.created_at
      )
      from public.profiles p where p.id = v_uid
    ),
    'clubs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'club_id', m.club_id,
        'club_name', c.name,
        'role', m.role,
        'status', m.status,
        'display_name', m.display_name,
        'joined_at', m.joined_at,
        'left_at', m.left_at
      ) order by m.joined_at)
      from public.club_members m
      join public.clubs c on c.id = m.club_id
      where m.user_id = v_uid
    ), '[]'::jsonb),
    'matches', coalesce((
      select jsonb_agg(jsonb_build_object(
        'match_id', mp.match_id,
        'side', mp.side,
        'result', mp.result
      ))
      from public.match_participants mp
      where mp.user_id = v_uid
    ), '[]'::jsonb),
    'jokgu_sets', coalesce((
      select jsonb_agg(to_jsonb(js) - 'id')
      from public.jokgu_sets js
      join public.match_participants mp on mp.match_id = js.match_id and mp.user_id = v_uid
    ), '[]'::jsonb),
    'golf_scores', coalesce((
      select jsonb_agg(to_jsonb(gs))
      from public.golf_scores gs
      where gs.user_id = v_uid
    ), '[]'::jsonb),
    'attendance', coalesce((
      select jsonb_agg(jsonb_build_object(
        'event_id', a.event_id,
        'method', a.method,
        'checked_at', a.checked_at
      ))
      from public.attendance a
      where a.user_id = v_uid
    ), '[]'::jsonb),
    'dues_payments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'item_id', dp.item_id,
        'paid', dp.paid,
        'paid_at', dp.paid_at,
        'memo', dp.memo
      ))
      from public.dues_payments dp
      where dp.user_id = v_uid
    ), '[]'::jsonb),
    'awards', coalesce((
      select jsonb_agg(jsonb_build_object(
        'grant_id', g.id,
        'award_type_id', g.award_type_id,
        'event_id', g.event_id,
        'status', g.status,
        'granted_at', g.granted_at
      ))
      from public.award_grants g
      where g.user_id = v_uid
    ), '[]'::jsonb)
  ) into v_out;

  return v_out;
end;
$$;

revoke all on function public.build_account_export(uuid) from public, anon, authenticated;
grant execute on function public.build_account_export(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- pg_cron → Edge account-delete-worker (매일 1회). vault 없으면 no-op.
-- ---------------------------------------------------------------------------
create or replace function public.invoke_account_delete_worker()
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
    where ds.name = 'account_delete_worker_url'
    limit 1;
    select ds.decrypted_secret into v_bearer
    from vault.decrypted_secrets ds
    where ds.name = 'account_delete_worker_bearer'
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

revoke all on function public.invoke_account_delete_worker() from public, anon, authenticated;
grant execute on function public.invoke_account_delete_worker() to service_role;

do $cron$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    begin
      perform cron.unschedule(j.jobid)
      from cron.job j
      where j.jobname = 'account-delete-worker-daily';
    exception
      when others then null;
    end;
    -- 매일 04:30 UTC ≈ 13:30 KST (push 등 새벽 작업과 겹치지 않게)
    perform cron.schedule(
      'account-delete-worker-daily',
      '30 4 * * *',
      $job$select public.invoke_account_delete_worker()$job$
    );
  end if;
exception
  when others then null;
end;
$cron$;

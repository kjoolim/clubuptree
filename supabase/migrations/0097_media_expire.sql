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

-- ══════════════════════════════════════════════════════════════
-- 4. 명부 병합 대상에 media_edge_idempotency.user_id (TC-DB-RS-04)
-- ══════════════════════════════════════════════════════════════

create or replace function public.merge_member_reference_targets()
returns table(table_name text, column_name text)
language sql
immutable
set search_path = public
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
    ('account_export_events', 'user_id'),
    ('member_grades', 'user_id'),
    ('member_grades', 'updated_by'),
    ('play_sessions', 'opened_by'),
    ('session_players', 'user_id'),
    ('session_players', 'checked_in_by'),
    ('session_queue', 'created_by'),
    ('session_games', 'updated_by'),
    ('session_games', 'pending_format_by'),
    ('session_game_edits', 'edited_by'),
    ('xp_events', 'user_id'),
    ('user_badges', 'user_id'),
    ('local_rules', 'updated_by'),
    ('local_rule_history', 'changed_by'),
    ('local_rule_acks', 'user_id'),
    ('bylaw_versions', 'created_by'),
    ('bylaw_ballots', 'user_id'),
    ('bylaw_consents', 'user_id'),
    -- T-070 media
    ('albums', 'created_by'),
    ('media', 'uploader_id'),
    ('upload_reservations', 'user_id'),
    ('user_upload_daily', 'user_id'),
    ('media_reports', 'reporter'),
    -- T-071 idempotency
    ('media_edge_idempotency', 'user_id')
$$;

create or replace function public.merge_member_composite_key_targets()
returns table(table_name text, column_name text)
language sql
immutable
set search_path = public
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
    ('account_deletions', 'user_id'),
    ('member_grades', 'user_id'),
    ('session_players', 'user_id'),
    ('xp_events', 'user_id'),
    ('user_badges', 'user_id'),
    ('local_rule_acks', 'user_id'),
    ('bylaw_ballots', 'user_id'),
    ('bylaw_consents', 'user_id'),
    -- T-070: PK (club_id, user_id, day)
    ('user_upload_daily', 'user_id'),
    -- T-071: PK (user_id, scope, key)
    ('media_edge_idempotency', 'user_id')
$$;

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
    elsif r.table_name = 'member_grades' and r.column_name = 'user_id' then
      update public.member_grades f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.member_grades t where t.club_id = f.club_id and t.user_id = p_to);
      delete from public.member_grades where user_id = p_from;
    elsif r.table_name = 'session_players' and r.column_name = 'user_id' then
      update public.session_players f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.session_players t where t.session_id = f.session_id and t.user_id = p_to);
      delete from public.session_players where user_id = p_from;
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
    elsif r.table_name = 'xp_events' and r.column_name = 'user_id' then
      delete from public.xp_events f
      where f.user_id = p_from
        and exists (
          select 1 from public.xp_events t
          where t.club_id = f.club_id
            and t.user_id = p_to
            and t.rule_key = f.rule_key
            and t.ref_id = f.ref_id
        );
      update public.xp_events set user_id = p_to where user_id = p_from;
    elsif r.table_name = 'user_badges' and r.column_name = 'user_id' then
      delete from public.user_badges f
      where f.user_id = p_from
        and exists (
          select 1 from public.user_badges t
          where t.club_id = f.club_id
            and t.user_id = p_to
            and t.badge_id = f.badge_id
        );
      update public.user_badges set user_id = p_to where user_id = p_from;
      update public.user_badges ub
      set featured = false
      from (
        select x.ctid as rid,
               row_number() over (
                 partition by x.club_id
                 order by x.earned_at asc, x.badge_id
               ) as rn
        from public.user_badges x
        where x.user_id = p_to and x.featured
      ) ranked
      where ub.ctid = ranked.rid and ranked.rn > 3;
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
    elsif r.table_name = 'local_rule_acks' and r.column_name = 'user_id' then
      update public.local_rule_acks t
      set acked_version_at = greatest(t.acked_version_at, f.acked_version_at)
      from public.local_rule_acks f
      where f.user_id = p_from and t.user_id = p_to and t.club_id = f.club_id;
      delete from public.local_rule_acks f
      using public.local_rule_acks t
      where f.user_id = p_from and t.user_id = p_to and t.club_id = f.club_id;
      update public.local_rule_acks set user_id = p_to where user_id = p_from;
    elsif r.table_name = 'bylaw_ballots' and r.column_name = 'user_id' then
      update public.bylaw_ballots t
      set choice = case when t.cast_at >= f.cast_at then t.choice else f.choice end,
          cast_at = greatest(t.cast_at, f.cast_at)
      from public.bylaw_ballots f
      where f.user_id = p_from and t.user_id = p_to and t.vote_id = f.vote_id;
      delete from public.bylaw_ballots f
      using public.bylaw_ballots t
      where f.user_id = p_from and t.user_id = p_to and t.vote_id = f.vote_id;
      update public.bylaw_ballots set user_id = p_to where user_id = p_from;
    elsif r.table_name = 'bylaw_consents' and r.column_name = 'user_id' then
      update public.bylaw_consents t
      set consented_at = least(t.consented_at, f.consented_at)
      from public.bylaw_consents f
      where f.user_id = p_from and t.user_id = p_to
        and t.club_id = f.club_id and t.version_id = f.version_id;
      delete from public.bylaw_consents f
      using public.bylaw_consents t
      where f.user_id = p_from and t.user_id = p_to
        and t.club_id = f.club_id and t.version_id = f.version_id;
      update public.bylaw_consents set user_id = p_to where user_id = p_from;
    elsif r.table_name = 'user_upload_daily' and r.column_name = 'user_id' then
      update public.user_upload_daily t
      set bytes = t.bytes + f.bytes,
          files = t.files + f.files
      from public.user_upload_daily f
      where f.user_id = p_from and t.user_id = p_to
        and t.club_id = f.club_id and t.day = f.day;
      delete from public.user_upload_daily f
      using public.user_upload_daily t
      where f.user_id = p_from and t.user_id = p_to
        and t.club_id = f.club_id and t.day = f.day;
      update public.user_upload_daily set user_id = p_to where user_id = p_from;
    elsif r.table_name = 'media_edge_idempotency' and r.column_name = 'user_id' then
      delete from public.media_edge_idempotency f
      using public.media_edge_idempotency t
      where f.user_id = p_from and t.user_id = p_to
        and t.scope = f.scope and t.key = f.key;
      update public.media_edge_idempotency set user_id = p_to where user_id = p_from;
    else
      execute format(
        'update public.%I set %I = $1 where %I = $2',
        r.table_name, r.column_name, r.column_name
      ) using p_to, p_from;
    end if;
  end loop;

  update public.session_queue
  set user_ids = public._bm_uuid_array_replace(user_ids, p_from, p_to)
  where p_from = any (user_ids);

  update public.session_games
  set team1 = public._bm_uuid_array_replace(team1, p_from, p_to),
      team2 = public._bm_uuid_array_replace(team2, p_from, p_to)
  where p_from = any (team1) or p_from = any (team2);

  update public.profiles
  set merged_into = p_to,
      is_placeholder = false,
      deleted_at = coalesce(deleted_at, now())
  where id = p_from;
end;
$$;


revoke execute on function public.merge_member_reference_targets() from public, anon, authenticated;
revoke execute on function public.merge_member_composite_key_targets() from public, anon, authenticated;
revoke execute on function public.merge_member_references(uuid, uuid) from public, anon, authenticated;
grant execute on function public.merge_member_references(uuid, uuid) to service_role;


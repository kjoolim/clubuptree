-- CLU-162 / FR-A05·A21: 운영진·진행자가 회원(명부 포함) 참석 응답을 대신 입력
-- set_member_rsvp · 정원·대기 로직은 apply_rsvp_change로 rsvp와 공유 (복붙 금지)

-- ── event_rsvps: 누가 넣었는지 기록 ─────────────────────────────
alter table public.event_rsvps
  add column if not exists set_by uuid references public.profiles,
  add column if not exists set_by_admin boolean not null default false;

comment on column public.event_rsvps.set_by is '응답을 기록한 사용자 (본인 또는 운영자)';
comment on column public.event_rsvps.set_by_admin is '운영진·진행자가 대신 입력했는지';

-- ── 공유 코어: 정원·대기·승격·XP (권한 검사는 호출측) ──────────
create or replace function public.apply_rsvp_change(
  p_event_id uuid,
  p_user_id uuid,
  p_status public.rsvp_status,
  p_set_by uuid,
  p_set_by_admin boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event public.events%rowtype;
  v_prev public.event_rsvps%rowtype;
  v_had_prev boolean := false;
  v_going int;
  v_status public.rsvp_status := p_status;
  v_pos int := null;
  v_promoted uuid;
  v_xp jsonb;
begin
  if p_event_id is null or p_user_id is null or p_set_by is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if p_status is null or p_status = 'waitlist' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select * into v_event from public.events where id = p_event_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_event.cancelled_at is not null then
    raise exception 'EVENT_CANCELLED' using errcode = 'P0001';
  end if;

  select * into v_prev
  from public.event_rsvps
  where event_id = p_event_id and user_id = p_user_id;
  v_had_prev := found;

  select count(*)::int into v_going
  from public.event_rsvps
  where event_id = p_event_id and status = 'going'
    and user_id <> p_user_id;

  if v_status = 'going' then
    if v_had_prev and v_prev.status = 'going' then
      update public.event_rsvps
      set set_by = p_set_by,
          set_by_admin = coalesce(p_set_by_admin, false),
          responded_at = now()
      where event_id = p_event_id and user_id = p_user_id;
      return jsonb_build_object('status', 'going', 'waitlist_pos', null, 'xp_awarded', 0);
    end if;
    if v_event.capacity is not null and v_going >= v_event.capacity then
      v_status := 'waitlist';
      select coalesce(max(waitlist_pos), 0) + 1 into v_pos
      from public.event_rsvps
      where event_id = p_event_id and status = 'waitlist'
        and user_id <> p_user_id;
    end if;
  end if;

  insert into public.event_rsvps (
    event_id, user_id, status, waitlist_pos, responded_at, set_by, set_by_admin
  )
  values (
    p_event_id, p_user_id, v_status, v_pos, now(),
    p_set_by, coalesce(p_set_by_admin, false)
  )
  on conflict (event_id, user_id) do update
  set status = excluded.status,
      waitlist_pos = excluded.waitlist_pos,
      responded_at = now(),
      set_by = excluded.set_by,
      set_by_admin = excluded.set_by_admin;

  v_xp := public.award_xp(v_event.club_id, p_user_id, 'rsvp', p_event_id);

  if v_had_prev and v_prev.status = 'going' and v_status <> 'going' then
    select user_id into v_promoted
    from public.event_rsvps
    where event_id = p_event_id and status = 'waitlist'
    order by waitlist_pos nulls last, responded_at
    limit 1
    for update;
    if v_promoted is not null then
      update public.event_rsvps
      set status = 'going', waitlist_pos = null, responded_at = now()
      where event_id = p_event_id and user_id = v_promoted;
      update public.event_rsvps e
      set waitlist_pos = s.ord
      from (
        select user_id, row_number() over (order by waitlist_pos nulls last, responded_at) as ord
        from public.event_rsvps
        where event_id = p_event_id and status = 'waitlist'
      ) s
      where e.event_id = p_event_id and e.user_id = s.user_id;
      perform public.enqueue_notification(
        v_promoted,
        v_event.club_id,
        'event.waitlist_promoted',
        'push.event.waitlist_promoted.title',
        'push.event.waitlist_promoted.body',
        jsonb_build_object('event_id', p_event_id, 'title', v_event.title),
        '/event/' || p_event_id::text,
        'event.waitlist_promoted:' || p_event_id::text || ':' || v_promoted::text,
        now()
      );
    end if;
  end if;

  return jsonb_build_object(
    'status', v_status,
    'waitlist_pos', v_pos,
    'xp_awarded', coalesce((v_xp->>'awarded')::int, 0)
  );
end;
$$;

revoke all on function public.apply_rsvp_change(uuid, uuid, public.rsvp_status, uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.apply_rsvp_change(uuid, uuid, public.rsvp_status, uuid, boolean)
  to service_role;

-- ── 본인 응답: 권한·마감 검사 후 공유 코어 호출 ────────────────
create or replace function public.rsvp(
  p_event_id uuid,
  p_status public.rsvp_status,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_event public.events%rowtype;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if p_status is null or p_status = 'waitlist' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select * into v_event from public.events where id = p_event_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_member(v_event.club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_event.cancelled_at is not null then
    raise exception 'EVENT_CANCELLED' using errcode = 'P0001';
  end if;
  if v_event.rsvp_deadline is not null
     and v_event.rsvp_deadline < now()
     and not public.is_club_admin(v_event.club_id) then
    raise exception 'RSVP_CLOSED' using errcode = 'P0001';
  end if;

  return public.apply_rsvp_change(
    p_event_id, v_uid, p_status, v_uid, false
  );
end;
$$;

revoke all on function public.rsvp(uuid, public.rsvp_status, text)
  from public, anon, authenticated;
grant execute on function public.rsvp(uuid, public.rsvp_status, text) to authenticated;

-- ── 운영자 대리 응답 ───────────────────────────────────────────
create or replace function public.set_member_rsvp(
  p_event_id uuid,
  p_member_id uuid,
  p_status public.rsvp_status
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_event public.events%rowtype;
  v_result jsonb;
  v_placeholder boolean;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if p_event_id is null or p_member_id is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if p_status is null or p_status = 'waitlist' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select * into v_event from public.events where id = p_event_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.can_manage_attendance(p_event_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if not exists (
    select 1
    from public.club_members m
    join public.profiles p on p.id = m.user_id
    where m.club_id = v_event.club_id
      and m.user_id = p_member_id
      and m.status = 'active'
      and p.merged_into is null
      and p.deleted_at is null
  ) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  v_result := public.apply_rsvp_change(
    p_event_id, p_member_id, p_status, v_uid, true
  );

  -- 가입 회원(자리 계정 아님)에게만 알림. 알림 설정은 enqueue_notification이 존중
  select coalesce(p.is_placeholder, false) into v_placeholder
  from public.profiles p where p.id = p_member_id;
  if not coalesce(v_placeholder, false) and p_member_id is distinct from v_uid then
    perform public.enqueue_notification(
      p_member_id,
      v_event.club_id,
      'event.rsvp_set_by_admin',
      'push.event.rsvp_set_by_admin.title',
      'push.event.rsvp_set_by_admin.body',
      jsonb_build_object(
        'event_id', p_event_id,
        'title', v_event.title,
        'status', v_result->>'status'
      ),
      '/event/' || p_event_id::text,
      'event.rsvp_set_by_admin:' || p_event_id::text || ':' || p_member_id::text || ':' || (v_result->>'status'),
      now()
    );
  end if;

  return v_result;
end;
$$;

revoke all on function public.set_member_rsvp(uuid, uuid, public.rsvp_status)
  from public, anon, authenticated;
grant execute on function public.set_member_rsvp(uuid, uuid, public.rsvp_status)
  to authenticated;

-- ── 운영자용 회원 응답 명부 (SCR-102 참석자 영역) ───────────────
create or replace function public.list_event_rsvp_roster(p_event_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_club uuid;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;

  select club_id into v_club from public.events where id = p_event_id;
  if v_club is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.can_manage_attendance(p_event_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  return coalesce(
    (
      select jsonb_agg(
        jsonb_build_object(
          'user_id', x.user_id,
          'name', x.name,
          'is_placeholder', x.is_placeholder,
          'status', x.status,
          'waitlist_pos', x.waitlist_pos,
          'set_by_admin', x.set_by_admin
        )
        order by x.sort_key, x.name
      )
      from (
        select
          m.user_id,
          coalesce(nullif(m.display_name, ''), p.nickname) as name,
          p.is_placeholder,
          r.status,
          r.waitlist_pos,
          coalesce(r.set_by_admin, false) as set_by_admin,
          case
            when r.status = 'going' then 0
            when r.status = 'waitlist' then 1
            when r.status = 'maybe' then 2
            when r.status = 'not_going' then 3
            else 4
          end as sort_key
        from public.club_members m
        join public.profiles p on p.id = m.user_id
        left join public.event_rsvps r
          on r.event_id = p_event_id and r.user_id = m.user_id
        where m.club_id = v_club
          and m.status = 'active'
          and p.merged_into is null
          and p.deleted_at is null
      ) x
    ),
    '[]'::jsonb
  );
end;
$$;

revoke all on function public.list_event_rsvp_roster(uuid)
  from public, anon, authenticated;
grant execute on function public.list_event_rsvp_roster(uuid) to authenticated;

-- ── 명부 병합 대상: event_rsvps.set_by (TC-DB-RS-04) ────────────
-- set_by는 PK가 아니라 merge_member_references else 분기(단순 update)로 처리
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
    ('event_rsvps', 'set_by'),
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
    ('albums', 'created_by'),
    ('media', 'uploader_id'),
    ('upload_reservations', 'user_id'),
    ('user_upload_daily', 'user_id'),
    ('media_reports', 'reporter'),
    ('media_edge_idempotency', 'user_id'),
    ('analytics_events', 'user_id'),
    ('club_analytics_settings', 'updated_by')
$$;

revoke execute on function public.merge_member_reference_targets() from public, anon, authenticated;

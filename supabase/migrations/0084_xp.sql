-- T-050: XP·레벨 (FR-C01, 04 §6)
-- xp_rules · xp_events · level_thresholds 시드, award_xp, 트리거 연동, 4주 연속 출석 cron

-- ══════════════════════════════════════════════════════════════
-- 1. 테이블
-- ══════════════════════════════════════════════════════════════

create table public.xp_rules (
  key text primary key,
  amount int not null check (amount > 0),
  daily_cap int check (daily_cap is null or daily_cap > 0)
);

create table public.xp_events (
  id bigserial primary key,
  club_id uuid not null references public.clubs on delete cascade,
  user_id uuid not null references public.profiles,
  rule_key text not null references public.xp_rules (key),
  amount int not null check (amount > 0),
  ref_id uuid not null,
  created_at timestamptz not null default now(),
  unique (club_id, user_id, rule_key, ref_id)
);

create index xp_events_user_day_idx
  on public.xp_events (club_id, user_id, rule_key, created_at desc);

create table public.level_thresholds (
  level int primary key check (level between 1 and 50),
  xp_required bigint not null check (xp_required >= 0)
);

-- P8: 로그인 사용자 읽기, 쓰기 없음
alter table public.xp_rules enable row level security;
alter table public.level_thresholds enable row level security;
-- P6: 서버 전용 쓰기
alter table public.xp_events enable row level security;

create policy xp_rules_select on public.xp_rules
  for select to authenticated using (true);

create policy level_thresholds_select on public.level_thresholds
  for select to authenticated using (true);

-- xp_events: 본인·같은 클럽 회원 읽기만 (쓰기는 security definer)
create policy xp_events_select on public.xp_events
  for select to authenticated using (
    user_id = auth.uid()
    or public.is_club_member(club_id)
  );

revoke all on table public.xp_rules from public, anon, authenticated;
revoke all on table public.level_thresholds from public, anon, authenticated;
revoke all on table public.xp_events from public, anon, authenticated;

grant select on table public.xp_rules to authenticated, service_role;
grant select on table public.level_thresholds to authenticated, service_role;
grant select on table public.xp_events to authenticated, service_role;
-- 쓰기는 service_role + security definer만 (테이블 grant INSERT 없음)

grant usage, select on sequence public.xp_events_id_seq to service_role;

-- ══════════════════════════════════════════════════════════════
-- 2. 시드 (PRD XP 표 · core gamification/xp.ts 와 동일)
-- ══════════════════════════════════════════════════════════════

insert into public.xp_rules (key, amount, daily_cap) values
  ('rsvp', 5, null),
  ('attend', 30, null),
  ('match_confirmed', 20, 5),
  ('confirm_other', 10, 5),
  ('win', 10, null),
  ('personal_best', 50, null),
  ('streak4', 100, null);

insert into public.level_thresholds (level, xp_required) values
  (1, 0),
  (2, 80),
  (3, 269),
  (4, 547),
  (5, 905),
  (6, 1337),
  (7, 1840),
  (8, 2409),
  (9, 3044),
  (10, 3741),
  (11, 4498),
  (12, 5315),
  (13, 6189),
  (14, 7120),
  (15, 8106),
  (16, 9146),
  (17, 10240),
  (18, 11386),
  (19, 12583),
  (20, 13832),
  (21, 15131),
  (22, 16480),
  (23, 17878),
  (24, 19324),
  (25, 20818),
  (26, 22360),
  (27, 23949),
  (28, 25584),
  (29, 27265),
  (30, 28992),
  (31, 30764),
  (32, 32581),
  (33, 34443),
  (34, 36348),
  (35, 38298),
  (36, 40291),
  (37, 42327),
  (38, 44406),
  (39, 46527),
  (40, 48691),
  (41, 50897),
  (42, 53144),
  (43, 55434),
  (44, 57764),
  (45, 60135),
  (46, 62547),
  (47, 65000),
  (48, 67493),
  (49, 70026),
  (50, 72599);

-- ══════════════════════════════════════════════════════════════
-- 3. award_xp · 레벨 계산
-- ══════════════════════════════════════════════════════════════

create or replace function public.level_from_xp(p_xp bigint)
returns int
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (
      select max(level)::int
      from public.level_thresholds
      where xp_required <= greatest(coalesce(p_xp, 0), 0)
    ),
    1
  );
$$;

create or replace function public.award_xp(
  p_club_id uuid,
  p_user_id uuid,
  p_rule_key text,
  p_ref_id uuid,
  p_now timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rule public.xp_rules%rowtype;
  v_member public.club_members%rowtype;
  v_day_start timestamptz;
  v_day_count int := 0;
  v_old_level int;
  v_new_xp bigint;
  v_new_level int;
  v_awarded int := 0;
begin
  if p_club_id is null or p_user_id is null or p_rule_key is null or p_ref_id is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select * into v_rule from public.xp_rules where key = p_rule_key;
  if not found then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  -- 활성 회원만
  select * into v_member
  from public.club_members
  where club_id = p_club_id and user_id = p_user_id and status = 'active'
  for update;
  if not found then
    return jsonb_build_object(
      'awarded', 0, 'xp', 0, 'level', 1,
      'leveled_up', false, 'old_level', 1, 'skipped', 'not_member'
    );
  end if;

  v_old_level := v_member.level;

  -- 중복 (같은 대상)
  if exists (
    select 1 from public.xp_events
    where club_id = p_club_id
      and user_id = p_user_id
      and rule_key = p_rule_key
      and ref_id = p_ref_id
  ) then
    return jsonb_build_object(
      'awarded', 0,
      'xp', v_member.xp,
      'level', v_member.level,
      'leveled_up', false,
      'old_level', v_old_level,
      'skipped', 'duplicate'
    );
  end if;

  -- 일일 한도 (Asia/Seoul 달력일)
  if v_rule.daily_cap is not null then
    v_day_start := date_trunc('day', coalesce(p_now, now()) at time zone 'Asia/Seoul')
      at time zone 'Asia/Seoul';
    select count(*)::int into v_day_count
    from public.xp_events
    where club_id = p_club_id
      and user_id = p_user_id
      and rule_key = p_rule_key
      and created_at >= v_day_start
      and created_at < v_day_start + interval '1 day';
    if v_day_count >= v_rule.daily_cap then
      return jsonb_build_object(
        'awarded', 0,
        'xp', v_member.xp,
        'level', v_member.level,
        'leveled_up', false,
        'old_level', v_old_level,
        'skipped', 'daily_cap'
      );
    end if;
  end if;

  v_awarded := v_rule.amount;
  insert into public.xp_events (club_id, user_id, rule_key, amount, ref_id, created_at)
  values (p_club_id, p_user_id, p_rule_key, v_awarded, p_ref_id, coalesce(p_now, now()));

  v_new_xp := v_member.xp + v_awarded;
  v_new_level := public.level_from_xp(v_new_xp);

  update public.club_members
  set xp = v_new_xp,
      level = v_new_level
  where club_id = p_club_id and user_id = p_user_id;

  if v_new_level > v_old_level then
    perform public.enqueue_notification(
      p_user_id,
      p_club_id,
      'level.up',
      'notif.level.up.title',
      'notif.level.up.body',
      jsonb_build_object('level', v_new_level, 'xp', v_new_xp, 'old_level', v_old_level),
      '/me',
      'level.up:' || p_club_id::text || ':' || p_user_id::text || ':' || v_new_level::text,
      coalesce(p_now, now())
    );
  end if;

  return jsonb_build_object(
    'awarded', v_awarded,
    'xp', v_new_xp,
    'level', v_new_level,
    'leveled_up', v_new_level > v_old_level,
    'old_level', v_old_level,
    'skipped', null
  );
end;
$$;

revoke all on function public.level_from_xp(bigint) from public, anon, authenticated;
revoke all on function public.award_xp(uuid, uuid, text, uuid, timestamptz)
  from public, anon, authenticated;
grant execute on function public.level_from_xp(bigint) to service_role;
grant execute on function public.award_xp(uuid, uuid, text, uuid, timestamptz) to service_role;

-- ══════════════════════════════════════════════════════════════
-- 4. 경기 확정 시 XP (참가자·승리·골프 베스트)
-- ══════════════════════════════════════════════════════════════

create or replace function public._award_match_xp(p_match_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_match public.matches%rowtype;
  r record;
  v_gross int;
  v_prev_best int;
begin
  select * into v_match from public.matches where id = p_match_id;
  if not found or v_match.status is distinct from 'confirmed' then
    return;
  end if;

  for r in
    select mp.user_id, mp.result
    from public.match_participants mp
    join public.profiles p on p.id = mp.user_id
    where mp.match_id = p_match_id
      and not coalesce(p.is_placeholder, false)
  loop
    perform public.award_xp(v_match.club_id, r.user_id, 'match_confirmed', p_match_id);

    if v_match.sport = 'jokgu' and r.result = 1 then
      perform public.award_xp(v_match.club_id, r.user_id, 'win', p_match_id);
    end if;

    if v_match.sport = 'golf' then
      select gs.gross into v_gross
      from public.golf_scores gs
      where gs.match_id = p_match_id and gs.user_id = r.user_id;
      if v_gross is not null then
        select min(gs.gross)::int into v_prev_best
        from public.golf_scores gs
        join public.matches m on m.id = gs.match_id
        where m.club_id = v_match.club_id
          and m.sport = 'golf'
          and m.status = 'confirmed'
          and m.id is distinct from p_match_id
          and gs.user_id = r.user_id;
        if v_prev_best is null or v_gross < v_prev_best then
          perform public.award_xp(v_match.club_id, r.user_id, 'personal_best', p_match_id);
        end if;
      end if;
    end if;
  end loop;
end;
$$;

revoke all on function public._award_match_xp(uuid) from public, anon, authenticated;

create or replace function public.on_match_confirmed_after()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if new.status = 'confirmed' then
      perform public.apply_match_rating(new.id);
      perform public._award_match_xp(new.id);
    end if;
    return null;
  end if;
  if new.status = 'confirmed' and old.status is distinct from 'confirmed' then
    perform public.apply_match_rating(new.id);
    perform public._award_match_xp(new.id);
  end if;
  return null;
end;
$$;

-- ══════════════════════════════════════════════════════════════
-- 5. confirm_match → confirm_other XP
-- ══════════════════════════════════════════════════════════════

create or replace function public.confirm_match(p_match_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_match public.matches%rowtype;
  v_my_side int;
  v_entered_side int;
  v_has_placeholder boolean;
  v_admin boolean;
begin
  if v_uid is null then
    raise exception 'UNAUTHORIZED' using errcode = 'P0001';
  end if;
  if p_match_id is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select * into v_match from public.matches where id = p_match_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_match.status is distinct from 'pending' then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;
  if not public.is_club_member(v_match.club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  v_admin := public.is_club_admin(v_match.club_id);

  select exists (
    select 1
    from public.match_participants mp
    join public.profiles p on p.id = mp.user_id
    where mp.match_id = p_match_id and p.is_placeholder
  ) into v_has_placeholder;

  if v_admin then
    null;
  else
    if v_has_placeholder then
      raise exception 'FORBIDDEN' using errcode = 'P0001';
    end if;
    select mp.side into v_my_side
    from public.match_participants mp
    where mp.match_id = p_match_id and mp.user_id = v_uid;
    if v_my_side is null then
      raise exception 'FORBIDDEN' using errcode = 'P0001';
    end if;
    if v_match.sport = 'jokgu' then
      select mp.side into v_entered_side
      from public.match_participants mp
      where mp.match_id = p_match_id and mp.user_id = v_match.entered_by;
      if v_entered_side is not null and v_my_side = v_entered_side then
        raise exception 'FORBIDDEN' using errcode = 'P0001';
      end if;
      if v_uid = v_match.entered_by then
        raise exception 'FORBIDDEN' using errcode = 'P0001';
      end if;
    else
      if v_uid = v_match.entered_by then
        raise exception 'FORBIDDEN' using errcode = 'P0001';
      end if;
    end if;
  end if;

  insert into public.match_confirmations (match_id, user_id, action, reason)
  values (p_match_id, v_uid, 'confirm', null)
  on conflict (match_id, user_id) do update
    set action = 'confirm', reason = null, created_at = now();

  update public.matches set status = 'confirmed' where id = p_match_id;

  -- 확인해주기 XP (본인이 참가자이거나 운영진이 확인한 경우 모두, 경기당 1회)
  perform public.award_xp(v_match.club_id, v_uid, 'confirm_other', p_match_id);

  return jsonb_build_object('status', 'confirmed');
end;
$$;

revoke all on function public.confirm_match(uuid) from public, anon, authenticated;
grant execute on function public.confirm_match(uuid) to authenticated;

-- ══════════════════════════════════════════════════════════════
-- 6. rsvp → rsvp XP
-- ══════════════════════════════════════════════════════════════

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
  v_prev public.event_rsvps%rowtype;
  v_had_prev boolean := false;
  v_going int;
  v_status public.rsvp_status := p_status;
  v_pos int := null;
  v_promoted uuid;
  v_xp jsonb;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if p_status is null or p_status = 'waitlist' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select * into v_event from public.events where id = p_event_id for update;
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

  select * into v_prev
  from public.event_rsvps
  where event_id = p_event_id and user_id = v_uid;
  v_had_prev := found;

  select count(*)::int into v_going
  from public.event_rsvps
  where event_id = p_event_id and status = 'going'
    and user_id <> v_uid;

  if v_status = 'going' then
    if v_had_prev and v_prev.status = 'going' then
      return jsonb_build_object('status', 'going', 'waitlist_pos', null, 'xp_awarded', 0);
    end if;
    if v_event.capacity is not null and v_going >= v_event.capacity then
      v_status := 'waitlist';
      select coalesce(max(waitlist_pos), 0) + 1 into v_pos
      from public.event_rsvps
      where event_id = p_event_id and status = 'waitlist'
        and user_id <> v_uid;
    end if;
  end if;

  insert into public.event_rsvps (event_id, user_id, status, waitlist_pos, responded_at)
  values (p_event_id, v_uid, v_status, v_pos, now())
  on conflict (event_id, user_id) do update
  set status = excluded.status,
      waitlist_pos = excluded.waitlist_pos,
      responded_at = now();

  -- 일정당 1회 (참석·불참·미정·대기 모두, unique로 중복 방지)
  v_xp := public.award_xp(v_event.club_id, v_uid, 'rsvp', p_event_id);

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

revoke all on function public.rsvp(uuid, public.rsvp_status, text) from public, anon, authenticated;
grant execute on function public.rsvp(uuid, public.rsvp_status, text) to authenticated;

-- ══════════════════════════════════════════════════════════════
-- 7. 출석 → attend XP
-- ══════════════════════════════════════════════════════════════

create or replace function public.check_in_qr(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_parts text[];
  v_event_id uuid;
  v_exp_epoch bigint;
  v_sig text;
  v_payload text;
  v_event public.events%rowtype;
  v_expect text;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if p_token is null or length(trim(p_token)) = 0 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  v_parts := string_to_array(p_token, '.');
  if array_length(v_parts, 1) <> 3 then
    raise exception 'QR_INVALID' using errcode = 'P0001';
  end if;

  begin
    v_event_id := v_parts[1]::uuid;
    v_exp_epoch := v_parts[2]::bigint;
  exception when others then
    raise exception 'QR_INVALID' using errcode = 'P0001';
  end;
  v_sig := v_parts[3];
  v_payload := v_parts[1] || '.' || v_parts[2];

  select * into v_event from public.events where id = v_event_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_member(v_event.club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  v_expect := encode(hmac(v_payload, coalesce(v_event.qr_secret, ''), 'sha256'), 'hex');
  if v_sig is distinct from v_expect then
    raise exception 'QR_INVALID' using errcode = 'P0001';
  end if;
  if to_timestamp(v_exp_epoch) < now() then
    raise exception 'QR_EXPIRED' using errcode = 'P0001';
  end if;

  insert into public.attendance (event_id, user_id, method, checked_by, checked_at)
  values (v_event_id, v_uid, 'qr', v_uid, now())
  on conflict (event_id, user_id) do update
  set method = excluded.method,
      checked_by = excluded.checked_by,
      checked_at = excluded.checked_at;

  perform public.award_xp(v_event.club_id, v_uid, 'attend', v_event_id);
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.confirm_attendance(p_event_id uuid, p_user_ids uuid[])
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_event public.events%rowtype;
  v_uid_row uuid;
  v_attended int := 0;
  v_no_shows int := 0;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;

  select * into v_event from public.events where id = p_event_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(v_event.club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  if p_user_ids is null then
    p_user_ids := array[]::uuid[];
  end if;

  foreach v_uid_row in array p_user_ids
  loop
    if not exists (
      select 1
      from public.club_members m
      join public.profiles p on p.id = m.user_id
      where m.club_id = v_event.club_id
        and m.user_id = v_uid_row
        and m.status = 'active'
        and p.merged_into is null
        and p.deleted_at is null
    ) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;

    insert into public.attendance (event_id, user_id, method, checked_by, checked_at)
    values (p_event_id, v_uid_row, 'admin', v_uid, now())
    on conflict (event_id, user_id) do update
    set method = 'admin',
        checked_by = excluded.checked_by,
        checked_at = excluded.checked_at;
    v_attended := v_attended + 1;
    perform public.award_xp(v_event.club_id, v_uid_row, 'attend', p_event_id);
  end loop;

  insert into public.no_shows (event_id, user_id)
  select r.event_id, r.user_id
  from public.event_rsvps r
  where r.event_id = p_event_id
    and r.status = 'going'
    and not (r.user_id = any (p_user_ids))
    and not exists (
      select 1 from public.attendance a
      where a.event_id = r.event_id and a.user_id = r.user_id
    )
  on conflict do nothing;

  get diagnostics v_no_shows = row_count;

  return jsonb_build_object(
    'attended', v_attended,
    'no_shows', v_no_shows
  );
end;
$$;

revoke all on function public.check_in_qr(text) from public, anon, authenticated;
revoke all on function public.confirm_attendance(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.check_in_qr(text) to authenticated;
grant execute on function public.confirm_attendance(uuid, uuid[]) to authenticated;

-- ══════════════════════════════════════════════════════════════
-- 8. 4주 연속 출석 (pg_cron 매일 04:00 KST)
-- ══════════════════════════════════════════════════════════════

create or replace function public._streak_week_ref(p_week_start date)
returns uuid
language sql
immutable
as $$
  select (
    '00000000-0000-4000-8000-'
    || lpad(to_char(p_week_start, 'YYYYMMDD'), 12, '0')
  )::uuid;
$$;

create or replace function public.evaluate_attendance_streaks(p_now timestamptz default now())
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count int := 0;
  r record;
  v_tz text;
  v_local timestamp;
  v_week_start date;
  v_weeks boolean[];
  v_i int;
  v_ws date;
  v_we date;
  v_has boolean;
begin
  for r in
    select m.club_id, m.user_id, coalesce(nullif(p.timezone, ''), 'Asia/Seoul') as tz
    from public.club_members m
    join public.profiles p on p.id = m.user_id
    where m.status = 'active'
      and p.merged_into is null
      and p.deleted_at is null
      and not coalesce(p.is_placeholder, false)
  loop
    v_tz := r.tz;
    begin
      v_local := coalesce(p_now, now()) at time zone v_tz;
    exception when others then
      v_tz := 'Asia/Seoul';
      v_local := coalesce(p_now, now()) at time zone v_tz;
    end;
    -- ISO 주: 월요일 시작
    v_week_start := (date_trunc('week', v_local))::date;

    v_weeks := array[]::boolean[];
    for v_i in 0..3 loop
      v_ws := v_week_start - (v_i * 7);
      v_we := v_ws + 7;
      select exists (
        select 1
        from public.attendance a
        join public.events e on e.id = a.event_id
        where e.club_id = r.club_id
          and a.user_id = r.user_id
          and (a.checked_at at time zone v_tz)::date >= v_ws
          and (a.checked_at at time zone v_tz)::date < v_we
      ) into v_has;
      v_weeks := array[v_has] || v_weeks;
    end loop;

    if v_weeks[1] and v_weeks[2] and v_weeks[3] and v_weeks[4] then
      if (public.award_xp(
        r.club_id,
        r.user_id,
        'streak4',
        public._streak_week_ref(v_week_start),
        coalesce(p_now, now())
      )->>'awarded')::int > 0 then
        v_count := v_count + 1;
      end if;
    end if;
  end loop;

  return v_count;
end;
$$;

revoke all on function public._streak_week_ref(date) from public, anon, authenticated;
revoke all on function public.evaluate_attendance_streaks(timestamptz)
  from public, anon, authenticated;
grant execute on function public.evaluate_attendance_streaks(timestamptz) to service_role;

do $cron$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    begin
      perform cron.unschedule(j.jobid)
      from cron.job j
      where j.jobname = 'evaluate-attendance-streaks-daily';
    exception
      when others then
        null;
    end;
    -- 04:00 KST ≈ 19:00 UTC
    perform cron.schedule(
      'evaluate-attendance-streaks-daily',
      '0 19 * * *',
      $job$select public.evaluate_attendance_streaks()$job$
    );
  end if;
exception
  when others then
    null;
end;
$cron$;

-- ══════════════════════════════════════════════════════════════
-- 9. 계정 병합 대상에 xp_events 추가
-- ══════════════════════════════════════════════════════════════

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
    ('xp_events', 'user_id')
$$;

revoke execute on function public.merge_member_reference_targets() from public, anon, authenticated;

-- UNIQUE(club_id, user_id, rule_key, ref_id) → composite-key 목록 필수 (TC-DB 0029 가드)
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
    ('account_deletions', 'user_id'),
    ('member_grades', 'user_id'),
    ('session_players', 'user_id'),
    ('xp_events', 'user_id')
$$;
revoke execute on function public.merge_member_composite_key_targets() from public, anon, authenticated;

-- merge: xp_events unique 충돌 처리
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


  -- 배열 열: user_ids / team1 / team2 원소 치환 (TC-DB-BM-09)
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




revoke execute on function public.merge_member_references(uuid, uuid) from public, anon, authenticated;
grant execute on function public.merge_member_references(uuid, uuid) to service_role;

-- T-051: 배지·칭호 (FR-C02·C03, 04 §6)
-- badges·user_badges·titles 시드, 판정·지급, 대표 배지 3개, 칭호 장착
-- migration 0088 (main 0087+1)

-- ══════════════════════════════════════════════════════════════
-- 1. 테이블
-- ══════════════════════════════════════════════════════════════

create table public.badges (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  sport public.sport_code,
  name_key text not null,
  desc_key text not null,
  icon text not null,
  rule jsonb not null
);

create table public.user_badges (
  club_id uuid not null references public.clubs on delete cascade,
  user_id uuid not null references public.profiles,
  badge_id uuid not null references public.badges,
  earned_at timestamptz not null default now(),
  featured boolean not null default false,
  primary key (club_id, user_id, badge_id)
);

create index user_badges_user_idx on public.user_badges (user_id);
create index user_badges_featured_idx
  on public.user_badges (club_id, user_id)
  where featured;

create table public.titles (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  name_key text not null,
  unlock jsonb not null
);

-- club_members.equipped_title_id → titles
alter table public.club_members
  drop constraint if exists club_members_equipped_title_id_fkey;
alter table public.club_members
  add constraint club_members_equipped_title_id_fkey
  foreign key (equipped_title_id) references public.titles (id);

-- 공개 뷰에 장착 칭호 노출 (이름 옆 표시, FR-C03)
-- CREATE OR REPLACE는 기존 열 이름·순서를 바꿀 수 없어 맨 뒤에만 추가한다.
create or replace view public.club_members_public
with (security_invoker = true)
as
select
  club_id,
  user_id,
  role,
  status,
  level,
  is_facilitator,
  display_name,
  joined_at,
  equipped_title_id
from public.club_members
where status = 'active'
   or user_id = auth.uid();

-- P8: badges·titles — 로그인 사용자 읽기, 쓰기 없음
alter table public.badges enable row level security;
alter table public.titles enable row level security;
alter table public.user_badges enable row level security;

create policy badges_select on public.badges
  for select to authenticated using (true);

create policy titles_select on public.titles
  for select to authenticated using (true);

-- user_badges: 같은 클럽 회원 읽기 (쓰기는 security definer / RPC)
create policy user_badges_select on public.user_badges
  for select to authenticated using (public.is_club_member(club_id));

revoke all on table public.badges from public, anon, authenticated;
revoke all on table public.titles from public, anon, authenticated;
revoke all on table public.user_badges from public, anon, authenticated;

grant select on table public.badges to authenticated, service_role;
grant select on table public.titles to authenticated, service_role;
grant select on table public.user_badges to authenticated, service_role;

-- ══════════════════════════════════════════════════════════════
-- 2. 시드 (core DEFAULT_BADGES / DEFAULT_TITLES 와 동일)
-- ══════════════════════════════════════════════════════════════

insert into public.badges (id, code, sport, name_key, desc_key, icon, rule) values
  (
    'a0510000-0000-4000-8000-000000000001',
    'first_match',
    null,
    'badges.first_match.name',
    'badges.first_match.desc',
    'first_match',
    '{"type":"first_match"}'::jsonb
  ),
  (
    'a0510000-0000-4000-8000-000000000002',
    'attend_10',
    null,
    'badges.attend_10.name',
    'badges.attend_10.desc',
    'attend_10',
    '{"type":"attend_count","count":10}'::jsonb
  ),
  (
    'a0510000-0000-4000-8000-000000000003',
    'streak_4w',
    null,
    'badges.streak_4w.name',
    'badges.streak_4w.desc',
    'streak_4w',
    '{"type":"attend_streak_weeks","weeks":4}'::jsonb
  ),
  (
    'a0510000-0000-4000-8000-000000000004',
    'life_best',
    'golf',
    'badges.life_best.name',
    'badges.life_best.desc',
    'life_best',
    '{"type":"life_best","sport":"golf"}'::jsonb
  ),
  (
    'a0510000-0000-4000-8000-000000000005',
    'win_10_row',
    'jokgu',
    'badges.win_10_row.name',
    'badges.win_10_row.desc',
    'win_10_row',
    '{"type":"win_streak","count":10}'::jsonb
  );

insert into public.titles (id, code, name_key, unlock) values
  (
    'b0510000-0000-4000-8000-000000000001',
    'attendance_king',
    'honorTitle.attendance_king.name',
    '{"badge":"attend_10"}'::jsonb
  ),
  (
    'b0510000-0000-4000-8000-000000000002',
    'single_handicapper',
    'honorTitle.single_handicapper.name',
    '{"level":10}'::jsonb
  ),
  (
    'b0510000-0000-4000-8000-000000000003',
    'jokgu_ironwall',
    'honorTitle.jokgu_ironwall.name',
    '{"badge":"win_10_row"}'::jsonb
  );

-- ══════════════════════════════════════════════════════════════
-- 3. 지급·알림 헬퍼
-- ══════════════════════════════════════════════════════════════

create or replace function public._badge_id(p_code text)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select id from public.badges where code = p_code;
$$;

create or replace function public.try_award_badge(
  p_club_id uuid,
  p_user_id uuid,
  p_code text,
  p_emit_feed boolean default true,
  p_feed_kind text default 'badge',
  p_params jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_badge_id uuid;
  v_rows int := 0;
begin
  if p_club_id is null or p_user_id is null or p_code is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select id into v_badge_id from public.badges where code = p_code;
  if v_badge_id is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  if not exists (
    select 1 from public.club_members
    where club_id = p_club_id and user_id = p_user_id and status = 'active'
  ) then
    return jsonb_build_object(
      'newly_awarded', false, 'owned', false, 'feed', false,
      'feed_kind', p_feed_kind, 'code', p_code, 'skipped', 'not_member'
    );
  end if;

  insert into public.user_badges (club_id, user_id, badge_id)
  values (p_club_id, p_user_id, v_badge_id)
  on conflict (club_id, user_id, badge_id) do nothing;
  get diagnostics v_rows = row_count;

  if v_rows > 0 then
    perform public.enqueue_notification(
      p_user_id,
      p_club_id,
      'badge.earned',
      'notif.badge.earned.title',
      'notif.badge.earned.body',
      jsonb_build_object('code', p_code) || coalesce(p_params, '{}'::jsonb),
      '/me/badges',
      'badge.earned:' || p_club_id::text || ':' || p_user_id::text || ':' || p_code,
      now()
    );
  end if;

  return jsonb_build_object(
    'newly_awarded', v_rows > 0,
    'owned', true,
    'feed', coalesce(p_emit_feed, false),
    'feed_kind', p_feed_kind,
    'code', p_code
  );
end;
$$;

revoke all on function public._badge_id(text) from public, anon, authenticated;
revoke all on function public.try_award_badge(uuid, uuid, text, boolean, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.try_award_badge(uuid, uuid, text, boolean, text, jsonb)
  to service_role;

-- ══════════════════════════════════════════════════════════════
-- 4. 경기 확정 시 배지 (first_match · life_best · win_10_row)
-- ══════════════════════════════════════════════════════════════

create or replace function public._jokgu_win_streak(
  p_club_id uuid,
  p_user_id uuid
)
returns int
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_streak int := 0;
  r record;
begin
  for r in
    select mp.result
    from public.match_participants mp
    join public.matches m on m.id = mp.match_id
    join public.profiles p on p.id = mp.user_id
    where m.club_id = p_club_id
      and m.sport = 'jokgu'
      and m.status = 'confirmed'
      and mp.user_id = p_user_id
      and not coalesce(p.is_placeholder, false)
    order by coalesce(m.confirmed_at, m.created_at) desc, m.id desc
  loop
    if r.result = 1 then
      v_streak := v_streak + 1;
    else
      exit;
    end if;
  end loop;
  return v_streak;
end;
$$;

revoke all on function public._jokgu_win_streak(uuid, uuid) from public, anon, authenticated;

create or replace function public._award_match_badges(p_match_id uuid)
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
  v_streak int;
  v_match_count int;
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
    select count(*)::int into v_match_count
    from public.match_participants mp2
    join public.matches m2 on m2.id = mp2.match_id
    join public.profiles p2 on p2.id = mp2.user_id
    where m2.club_id = v_match.club_id
      and m2.status = 'confirmed'
      and mp2.user_id = r.user_id
      and not coalesce(p2.is_placeholder, false);

    if v_match_count >= 1 then
      perform public.try_award_badge(
        v_match.club_id, r.user_id, 'first_match', true, 'badge',
        jsonb_build_object('match_id', p_match_id)
      );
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
          perform public.try_award_badge(
            v_match.club_id, r.user_id, 'life_best', true, 'life_best',
            jsonb_build_object('match_id', p_match_id, 'gross', v_gross)
          );
        end if;
      end if;
    end if;

    if v_match.sport = 'jokgu' then
      v_streak := public._jokgu_win_streak(v_match.club_id, r.user_id);
      if v_streak = 10 then
        perform public.try_award_badge(
          v_match.club_id, r.user_id, 'win_10_row', true, 'win_streak',
          jsonb_build_object('match_id', p_match_id, 'streak', v_streak)
        );
      end if;
    end if;
  end loop;
end;
$$;

revoke all on function public._award_match_badges(uuid) from public, anon, authenticated;

-- 기존 XP 트리거에 배지 지급 연결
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
      perform public._award_match_badges(new.id);
    end if;
    return null;
  end if;
  if new.status = 'confirmed' and old.status is distinct from 'confirmed' then
    perform public.apply_match_rating(new.id);
    perform public._award_match_xp(new.id);
    perform public._award_match_badges(new.id);
  end if;
  return null;
end;
$$;

-- ══════════════════════════════════════════════════════════════
-- 5. 출석 배지 (attend_10) + 4주 연속 (streak_4w)
-- ══════════════════════════════════════════════════════════════

create or replace function public._maybe_award_attend_badges(
  p_club_id uuid,
  p_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count int;
begin
  select count(*)::int into v_count
  from public.attendance a
  join public.events e on e.id = a.event_id
  where e.club_id = p_club_id and a.user_id = p_user_id;

  if v_count >= 10 then
    perform public.try_award_badge(p_club_id, p_user_id, 'attend_10', true, 'badge', '{}'::jsonb);
  end if;
end;
$$;

revoke all on function public._maybe_award_attend_badges(uuid, uuid)
  from public, anon, authenticated;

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
  perform public._maybe_award_attend_badges(v_event.club_id, v_uid);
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
    perform public._maybe_award_attend_badges(v_event.club_id, v_uid_row);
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

-- streak_4w: XP streak cron과 함께 지급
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
      perform public.try_award_badge(
        r.club_id, r.user_id, 'streak_4w', true, 'badge',
        jsonb_build_object('week_start', v_week_start)
      );
    end if;
  end loop;

  return v_count;
end;
$$;

revoke all on function public.evaluate_attendance_streaks(timestamptz)
  from public, anon, authenticated;
grant execute on function public.evaluate_attendance_streaks(timestamptz) to service_role;

-- ══════════════════════════════════════════════════════════════
-- 6. RPC: 대표 배지 · 칭호 장착
-- ══════════════════════════════════════════════════════════════

create or replace function public.set_featured_badges(
  p_club_id uuid,
  p_badge_ids uuid[]
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_ids uuid[];
  v_id uuid;
  v_owned int;
begin
  if v_uid is null then
    raise exception 'UNAUTHORIZED' using errcode = 'P0001';
  end if;
  if p_club_id is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if not public.is_club_member(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  v_ids := coalesce(p_badge_ids, array[]::uuid[]);
  if cardinality(v_ids) > 3 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if cardinality(v_ids) <> (select count(distinct x) from unnest(v_ids) as x) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  foreach v_id in array v_ids
  loop
    select count(*)::int into v_owned
    from public.user_badges
    where club_id = p_club_id and user_id = v_uid and badge_id = v_id;
    if v_owned = 0 then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end loop;

  update public.user_badges
  set featured = false
  where club_id = p_club_id and user_id = v_uid and featured;

  if cardinality(v_ids) > 0 then
    update public.user_badges
    set featured = true
    where club_id = p_club_id
      and user_id = v_uid
      and badge_id = any (v_ids);
  end if;
end;
$$;

create or replace function public.equip_title(
  p_club_id uuid,
  p_title_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_title public.titles%rowtype;
  v_member public.club_members%rowtype;
  v_unlock jsonb;
  v_ok boolean := false;
  v_badge_code text;
  v_need_level int;
begin
  if v_uid is null then
    raise exception 'UNAUTHORIZED' using errcode = 'P0001';
  end if;
  if p_club_id is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if not public.is_club_member(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  select * into v_member
  from public.club_members
  where club_id = p_club_id and user_id = v_uid and status = 'active'
  for update;
  if not found then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  -- null → 장착 해제
  if p_title_id is null then
    update public.club_members
    set equipped_title_id = null
    where club_id = p_club_id and user_id = v_uid;
    return;
  end if;

  select * into v_title from public.titles where id = p_title_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;

  v_unlock := v_title.unlock;
  if v_unlock ? 'level' then
    v_need_level := (v_unlock->>'level')::int;
    v_ok := v_member.level >= v_need_level;
  elsif v_unlock ? 'badge' then
    v_badge_code := v_unlock->>'badge';
    v_ok := exists (
      select 1
      from public.user_badges ub
      join public.badges b on b.id = ub.badge_id
      where ub.club_id = p_club_id
        and ub.user_id = v_uid
        and b.code = v_badge_code
    );
  end if;

  if not v_ok then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;

  update public.club_members
  set equipped_title_id = p_title_id
  where club_id = p_club_id and user_id = v_uid;
end;
$$;

revoke all on function public.set_featured_badges(uuid, uuid[])
  from public, anon, authenticated;
revoke all on function public.equip_title(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.set_featured_badges(uuid, uuid[]) to authenticated;
grant execute on function public.equip_title(uuid, uuid) to authenticated;

-- ══════════════════════════════════════════════════════════════
-- 7. merge 가드: user_badges (0084 목록 + user_badges)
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
    ('xp_events', 'user_id'),
    ('user_badges', 'user_id')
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
    ('xp_events', 'user_id'),
    ('user_badges', 'user_id')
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

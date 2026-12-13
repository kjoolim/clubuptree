-- T-132: 배드민턴 게임판 스키마·RPC (FR-I03~I10, 04 §6-3)
-- 테이블·RLS·GRANT·RPC·apply_session_dispatch·pg_cron·병합(배열)·Realtime
-- 매칭 공식은 packages/core (Edge session-dispatch). SQL은 잠금·버전·배정·시간초과만.
-- Elo 일괄은 T-137. Edge session-display는 T-136.

-- ══════════════════════════════════════════════════════════════
-- 1. 테이블
-- ══════════════════════════════════════════════════════════════

create table if not exists public.play_sessions (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs on delete cascade,
  event_id uuid unique references public.events on delete set null,
  status text not null default 'open' check (status in ('open','closed')),
  courts jsonb not null,
  default_format jsonb not null,
  rules jsonb not null,
  display_token text unique,
  kiosk_enabled boolean not null default false,
  state_version bigint not null default 0,
  opened_by uuid not null references public.profiles,
  opened_at timestamptz not null default now(),
  auto_close_at timestamptz,
  closed_at timestamptz,
  locked_at timestamptz,
  constraint play_sessions_courts_array check (jsonb_typeof(courts) = 'array'),
  constraint play_sessions_default_format_obj check (jsonb_typeof(default_format) = 'object'),
  constraint play_sessions_rules_obj check (jsonb_typeof(rules) = 'object')
);
create index if not exists play_sessions_club_status_idx
  on public.play_sessions (club_id, status);

create table if not exists public.session_players (
  session_id uuid not null references public.play_sessions on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  state text not null check (state in ('in','resting','out')),
  checked_in_at timestamptz not null default now(),
  checked_out_at timestamptz,
  checked_in_by uuid references public.profiles,
  games_played int not null default 0 check (games_played >= 0),
  consecutive_games int not null default 0 check (consecutive_games >= 0),
  primary key (session_id, user_id)
);
create index if not exists session_players_user_idx on public.session_players (user_id);

create table if not exists public.session_queue (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.play_sessions on delete cascade,
  mode text not null check (mode in ('solo','pair','four')),
  user_ids uuid[] not null,
  game_type text not null default 'any' check (game_type in ('any','md','wd','xd')),
  created_by uuid not null references public.profiles,
  created_at timestamptz not null default now(),
  matched_game_id uuid,
  constraint session_queue_user_ids_len check (
    (mode = 'solo' and cardinality(user_ids) = 1)
    or (mode = 'pair' and cardinality(user_ids) = 2)
    or (mode = 'four' and cardinality(user_ids) = 4)
  )
);
create index if not exists session_queue_session_unmatched_idx
  on public.session_queue (session_id, created_at)
  where matched_game_id is null;

create table if not exists public.session_games (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.play_sessions on delete cascade,
  seq int not null,
  status text not null check (status in ('queued','called','playing','finished','void')),
  court_no int,
  team1 uuid[] not null check (cardinality(team1) = 2),
  team2 uuid[] not null check (cardinality(team2) = 2),
  format jsonb not null,
  scores jsonb not null default '[]'::jsonb,
  winner smallint check (winner in (1, 2)),
  source text not null check (source in ('auto','pair','four','manual')),
  called_at timestamptz,
  started_at timestamptz,
  finished_at timestamptz,
  pending_format jsonb,
  pending_format_by uuid references public.profiles,
  updated_by uuid references public.profiles,
  updated_at timestamptz not null default now(),
  constraint session_games_scores_array check (jsonb_typeof(scores) = 'array'),
  constraint session_games_unique_seq unique (session_id, seq)
);
create unique index if not exists one_game_per_court
  on public.session_games (session_id, court_no)
  where status in ('called', 'playing');
create index if not exists session_games_session_status_idx
  on public.session_games (session_id, status);

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'session_queue_matched_game_id_fkey'
  ) then
    alter table public.session_queue
      add constraint session_queue_matched_game_id_fkey
      foreign key (matched_game_id) references public.session_games(id) on delete set null;
  end if;
end $$;

create table if not exists public.session_game_edits (
  id bigserial primary key,
  game_id uuid not null references public.session_games on delete cascade,
  edited_by uuid not null references public.profiles,
  before jsonb not null,
  after jsonb not null,
  reason text,
  created_at timestamptz not null default now()
);
create index if not exists session_game_edits_game_idx
  on public.session_game_edits (game_id, created_at);

-- ══════════════════════════════════════════════════════════════
-- 2. RLS · GRANT
-- ══════════════════════════════════════════════════════════════

alter table public.play_sessions enable row level security;
alter table public.session_players enable row level security;
alter table public.session_queue enable row level security;
alter table public.session_games enable row level security;
alter table public.session_game_edits enable row level security;

drop policy if exists play_sessions_select on public.play_sessions;
create policy play_sessions_select on public.play_sessions
  for select using (public.is_club_member(club_id));

drop policy if exists session_players_select on public.session_players;
create policy session_players_select on public.session_players
  for select using (
    exists (
      select 1 from public.play_sessions s
      where s.id = session_id and public.is_club_member(s.club_id)
    )
  );

drop policy if exists session_queue_select on public.session_queue;
create policy session_queue_select on public.session_queue
  for select using (
    exists (
      select 1 from public.play_sessions s
      where s.id = session_id and public.is_club_member(s.club_id)
    )
  );

drop policy if exists session_games_select on public.session_games;
create policy session_games_select on public.session_games
  for select using (
    exists (
      select 1 from public.play_sessions s
      where s.id = session_id and public.is_club_member(s.club_id)
    )
  );

drop policy if exists session_game_edits_select on public.session_game_edits;
create policy session_game_edits_select on public.session_game_edits
  for select using (
    exists (
      select 1
      from public.session_games g
      join public.play_sessions s on s.id = g.session_id
      where g.id = game_id and public.is_club_member(s.club_id)
    )
  );

revoke all on table public.play_sessions from public, anon, authenticated;
revoke all on table public.session_players from public, anon, authenticated;
revoke all on table public.session_queue from public, anon, authenticated;
revoke all on table public.session_games from public, anon, authenticated;
revoke all on table public.session_game_edits from public, anon, authenticated;

grant select on table public.play_sessions to authenticated;
grant select on table public.session_players to authenticated;
grant select on table public.session_queue to authenticated;
grant select on table public.session_games to authenticated;
grant select on table public.session_game_edits to authenticated;

-- ══════════════════════════════════════════════════════════════
-- 3. 헬퍼
-- ══════════════════════════════════════════════════════════════

create or replace function public._bm_require_member(p_club uuid)
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'UNAUTHORIZED' using errcode = 'P0001';
  end if;
  if p_club is null or not public.is_club_member(p_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  return v_uid;
end;
$$;
revoke all on function public._bm_require_member(uuid) from public, anon, authenticated;

create or replace function public._bm_require_admin(p_club uuid)
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'UNAUTHORIZED' using errcode = 'P0001';
  end if;
  if p_club is null or not public.is_club_admin(p_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  return v_uid;
end;
$$;
revoke all on function public._bm_require_admin(uuid) from public, anon, authenticated;

create or replace function public._bm_validate_courts(p jsonb)
returns boolean
language plpgsql
immutable
as $$
declare
  e jsonb;
  v_nos int[] := '{}';
  v_no int;
  v_label text;
begin
  if p is null or jsonb_typeof(p) <> 'array'
     or jsonb_array_length(p) < 1 or jsonb_array_length(p) > 20 then
    return false;
  end if;
  for e in select value from jsonb_array_elements(p) loop
    if jsonb_typeof(e) <> 'object' then return false; end if;
    if jsonb_typeof(e->'no') <> 'number' then return false; end if;
    v_no := (e->>'no')::int;
    if v_no < 1 or v_no > 99 then return false; end if;
    if v_no = any (v_nos) then return false; end if;
    v_nos := array_append(v_nos, v_no);
    v_label := nullif(btrim(e->>'label'), '');
    if v_label is null or char_length(v_label) > 40 then return false; end if;
    if e ? 'blocked' and jsonb_typeof(e->'blocked') <> 'boolean' then return false; end if;
  end loop;
  return true;
end;
$$;
revoke all on function public._bm_validate_courts(jsonb) from public, anon, authenticated;

create or replace function public._bm_uuid_array_replace(p_arr uuid[], p_from uuid, p_to uuid)
returns uuid[]
language sql
immutable
as $$
  select coalesce(
    array(
      select case when x = p_from then p_to else x end
      from unnest(coalesce(p_arr, '{}'::uuid[])) as x
    ),
    '{}'::uuid[]
  );
$$;
revoke all on function public._bm_uuid_array_replace(uuid[], uuid, uuid) from public, anon, authenticated;

create or replace function public._bm_game_participants(p_team1 uuid[], p_team2 uuid[])
returns uuid[]
language sql
immutable
as $$
  select p_team1 || p_team2;
$$;
revoke all on function public._bm_game_participants(uuid[], uuid[]) from public, anon, authenticated;

create or replace function public._bm_can_edit_game(
  p_session public.play_sessions,
  p_game public.session_games,
  p_uid uuid
)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_parts uuid[];
  v_state text;
begin
  if public.is_club_admin(p_session.club_id) then
    return true;
  end if;
  if p_session.status <> 'open' or p_session.locked_at is not null then
    return false;
  end if;
  v_parts := public._bm_game_participants(p_game.team1, p_game.team2);
  if not (p_uid = any (v_parts)) then
    return false;
  end if;
  select state into v_state
  from public.session_players
  where session_id = p_session.id and user_id = p_uid;
  return coalesce(v_state, 'out') <> 'out';
end;
$$;
revoke all on function public._bm_can_edit_game(public.play_sessions, public.session_games, uuid)
  from public, anon, authenticated;

create or replace function public._bm_next_seq(p_session uuid)
returns int
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(max(seq), 0) + 1 from public.session_games where session_id = p_session;
$$;
revoke all on function public._bm_next_seq(uuid) from public, anon, authenticated;

create or replace function public._bm_bump_state(p_session uuid)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ver bigint;
begin
  update public.play_sessions
  set state_version = state_version + 1
  where id = p_session
  returning state_version into v_ver;
  return coalesce(v_ver, 0);
end;
$$;
revoke all on function public._bm_bump_state(uuid) from public, anon, authenticated;

-- ══════════════════════════════════════════════════════════════
-- 4. RPC (클라이언트)
-- ══════════════════════════════════════════════════════════════

create or replace function public.open_session(p_payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event uuid := nullif(p_payload->>'event_id', '')::uuid;
  v_club uuid;
  v_uid uuid;
  v_courts jsonb := p_payload->'courts';
  v_format jsonb := p_payload->'default_format';
  v_rules jsonb := p_payload->'rules';
  v_kiosk boolean := coalesce((p_payload->>'kiosk_enabled')::boolean, false);
  v_auto_hours numeric;
  v_id uuid;
  v_settings public.club_settings%rowtype;
  v_sport public.sport_code;
  v_token text;
begin
  if v_event is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  select e.club_id, c.sport into v_club, v_sport
  from public.events e
  join public.clubs c on c.id = e.club_id
  where e.id = v_event;
  if v_club is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_sport is distinct from 'badminton' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  v_uid := public._bm_require_admin(v_club);

  if exists (select 1 from public.play_sessions where event_id = v_event and status = 'open') then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  select * into v_settings from public.club_settings where club_id = v_club;
  if v_format is null or v_format = 'null'::jsonb then
    v_format := v_settings.bm_formats->0;
  end if;
  if v_rules is null or v_rules = 'null'::jsonb then
    v_rules := v_settings.bm_rules;
  end if;
  if not public._bm_validate_courts(v_courts) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if not public._bm_validate_formats(jsonb_build_array(v_format)) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if not public._bm_validate_rules(v_rules) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  v_auto_hours := coalesce((v_rules->>'auto_close_hours')::numeric, 2);
  v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');

  insert into public.play_sessions (
    club_id, event_id, status, courts, default_format, rules,
    display_token, kiosk_enabled, state_version, opened_by, opened_at, auto_close_at
  ) values (
    v_club, v_event, 'open', v_courts, v_format, v_rules,
    v_token, v_kiosk, 0, v_uid, now(),
    now() + make_interval(hours => greatest(1, least(12, v_auto_hours::int)))
  ) returning id into v_id;

  return v_id;
end;
$$;

create or replace function public.close_session(p_session_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sess public.play_sessions%rowtype;
begin
  select * into v_sess from public.play_sessions where id = p_session_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  perform public._bm_require_admin(v_sess.club_id);
  if v_sess.status = 'closed' then
    return;
  end if;
  update public.play_sessions
  set status = 'closed',
      closed_at = now(),
      locked_at = now(),
      display_token = null,
      state_version = state_version + 1
  where id = p_session_id;
end;
$$;

create or replace function public.check_in(p_session_id uuid, p_user_id uuid default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sess public.play_sessions%rowtype;
  v_uid uuid;
  v_target uuid;
begin
  select * into v_sess from public.play_sessions where id = p_session_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_sess.status <> 'open' then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;
  v_uid := public._bm_require_member(v_sess.club_id);
  v_target := coalesce(p_user_id, v_uid);
  if v_target <> v_uid then
    if not (public.is_club_admin(v_sess.club_id) or v_sess.kiosk_enabled) then
      raise exception 'FORBIDDEN' using errcode = 'P0001';
    end if;
    if not exists (
      select 1 from public.club_members m
      where m.club_id = v_sess.club_id and m.user_id = v_target and m.status = 'active'
    ) then
      raise exception 'FORBIDDEN' using errcode = 'P0001';
    end if;
  end if;

  insert into public.session_players as sp (
    session_id, user_id, state, checked_in_at, checked_out_at, checked_in_by, games_played, consecutive_games
  ) values (
    p_session_id, v_target, 'in', now(), null,
    case when v_target <> v_uid then v_uid else null end,
    0, 0
  )
  on conflict (session_id, user_id) do update
  set state = 'in',
      checked_in_at = case when sp.state = 'out' then now() else sp.checked_in_at end,
      checked_out_at = null,
      checked_in_by = case when v_target <> v_uid then v_uid else sp.checked_in_by end,
      consecutive_games = case when sp.state = 'out' then 0 else sp.consecutive_games end;

  perform public._bm_bump_state(p_session_id);
end;
$$;

create or replace function public.check_out(p_session_id uuid, p_user_id uuid default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sess public.play_sessions%rowtype;
  v_uid uuid;
  v_target uuid;
begin
  select * into v_sess from public.play_sessions where id = p_session_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  v_uid := public._bm_require_member(v_sess.club_id);
  v_target := coalesce(p_user_id, v_uid);
  if v_target <> v_uid and not (
    public.is_club_admin(v_sess.club_id) or v_sess.kiosk_enabled
  ) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  update public.session_players
  set state = 'out',
      checked_out_at = now(),
      consecutive_games = 0
  where session_id = p_session_id and user_id = v_target and state <> 'out';

  delete from public.session_queue q
  where q.session_id = p_session_id
    and q.matched_game_id is null
    and v_target = any (q.user_ids);

  -- 매칭은 앱/cron이 session-dispatch 호출 (실패해도 이 RPC는 성공)
  perform public._bm_bump_state(p_session_id);
end;
$$;

create or replace function public.set_resting(p_session_id uuid, p_resting boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sess public.play_sessions%rowtype;
  v_uid uuid;
begin
  select * into v_sess from public.play_sessions where id = p_session_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_sess.status <> 'open' then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;
  v_uid := public._bm_require_member(v_sess.club_id);

  update public.session_players
  set state = case when p_resting then 'resting' else 'in' end,
      consecutive_games = case when p_resting then 0 else consecutive_games end
  where session_id = p_session_id and user_id = v_uid and state <> 'out';
  if not found then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;

  if p_resting then
    delete from public.session_queue q
    where q.session_id = p_session_id
      and q.matched_game_id is null
      and v_uid = any (q.user_ids);
  end if;
  perform public._bm_bump_state(p_session_id);
end;
$$;

create or replace function public.enqueue(
  p_session_id uuid,
  p_mode text,
  p_user_ids uuid[],
  p_game_type text default 'any'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sess public.play_sessions%rowtype;
  v_uid uuid;
  v_modes text[];
  v_id uuid;
  v_u uuid;
  v_need int;
begin
  select * into v_sess from public.play_sessions where id = p_session_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_sess.status <> 'open' then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;
  v_uid := public._bm_require_member(v_sess.club_id);

  if p_mode not in ('solo','pair','four') then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if coalesce(p_game_type, 'any') not in ('any','md','wd','xd') then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select array(select jsonb_array_elements_text(v_sess.rules->'queue_modes'))
  into v_modes;
  if not (p_mode = any (v_modes)) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  v_need := case p_mode when 'solo' then 1 when 'pair' then 2 else 4 end;
  if p_user_ids is null or cardinality(p_user_ids) <> v_need then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if (select count(distinct x) from unnest(p_user_ids) x) <> v_need then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if not (v_uid = any (p_user_ids)) and not public.is_club_admin(v_sess.club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  foreach v_u in array p_user_ids loop
    if not exists (
      select 1 from public.session_players sp
      where sp.session_id = p_session_id and sp.user_id = v_u and sp.state = 'in'
    ) then
      raise exception 'INVALID_STATE' using errcode = 'P0001';
    end if;
    if exists (
      select 1 from public.session_queue q
      where q.session_id = p_session_id and q.matched_game_id is null and v_u = any (q.user_ids)
    ) or exists (
      select 1 from public.session_games g
      where g.session_id = p_session_id
        and g.status in ('queued','called','playing')
        and (v_u = any (g.team1) or v_u = any (g.team2))
    ) then
      raise exception 'CONFLICT' using errcode = 'P0001';
    end if;
  end loop;

  insert into public.session_queue (session_id, mode, user_ids, game_type, created_by)
  values (p_session_id, p_mode, p_user_ids, coalesce(p_game_type, 'any'), v_uid)
  returning id into v_id;

  perform public._bm_bump_state(p_session_id);
  -- 앱이 이어서 session-dispatch 호출 (5xx여도 enqueue 성공 유지)
  return v_id;
end;
$$;

create or replace function public.leave_queue(p_queue_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_q public.session_queue%rowtype;
  v_sess public.play_sessions%rowtype;
  v_uid uuid;
begin
  select * into v_q from public.session_queue where id = p_queue_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_q.matched_game_id is not null then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;
  select * into v_sess from public.play_sessions where id = v_q.session_id;
  v_uid := public._bm_require_member(v_sess.club_id);
  if not (v_uid = any (v_q.user_ids)) and not public.is_club_admin(v_sess.club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  delete from public.session_queue where id = p_queue_id;
  perform public._bm_bump_state(v_q.session_id);
end;
$$;

create or replace function public.court_start(p_game_id uuid, p_format jsonb default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_game public.session_games%rowtype;
  v_sess public.play_sessions%rowtype;
  v_uid uuid;
begin
  select * into v_game from public.session_games where id = p_game_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  select * into v_sess from public.play_sessions where id = v_game.session_id for update;
  if v_sess.status <> 'open' then raise exception 'INVALID_STATE' using errcode = 'P0001'; end if;
  v_uid := public._bm_require_member(v_sess.club_id);
  if not public._bm_can_edit_game(v_sess, v_game, v_uid)
     and not (v_sess.kiosk_enabled and public.is_club_member(v_sess.club_id)) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_game.status <> 'called' then raise exception 'INVALID_STATE' using errcode = 'P0001'; end if;
  if p_format is not null and p_format <> 'null'::jsonb then
    if not public._bm_validate_formats(jsonb_build_array(p_format)) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    v_game.format := p_format;
  end if;
  update public.session_games
  set status = 'playing', started_at = now(), format = v_game.format,
      updated_by = v_uid, updated_at = now()
  where id = p_game_id;
  perform public._bm_bump_state(v_game.session_id);
end;
$$;

create or replace function public.confirm_format_change(p_game_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_game public.session_games%rowtype;
  v_sess public.play_sessions%rowtype;
  v_uid uuid;
  v_parts uuid[];
  v_opp uuid[];
begin
  select * into v_game from public.session_games where id = p_game_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  select * into v_sess from public.play_sessions where id = v_game.session_id;
  v_uid := public._bm_require_member(v_sess.club_id);
  if v_game.pending_format is null then raise exception 'INVALID_STATE' using errcode = 'P0001'; end if;
  if v_game.pending_format_by = v_uid then raise exception 'FORBIDDEN' using errcode = 'P0001'; end if;
  v_parts := public._bm_game_participants(v_game.team1, v_game.team2);
  if not (v_uid = any (v_parts)) and not public.is_club_admin(v_sess.club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_game.pending_format_by = any (v_game.team1) then v_opp := v_game.team2; else v_opp := v_game.team1; end if;
  if not public.is_club_admin(v_sess.club_id) and not (v_uid = any (v_opp)) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  insert into public.session_game_edits (game_id, edited_by, before, after, reason)
  values (p_game_id, v_uid, jsonb_build_object('format', v_game.format),
          jsonb_build_object('format', v_game.pending_format), 'format_confirm');
  update public.session_games
  set format = pending_format, pending_format = null, pending_format_by = null,
      updated_by = v_uid, updated_at = now()
  where id = p_game_id;
end;
$$;

create or replace function public.update_score(p_game_id uuid, p_scores jsonb, p_format jsonb default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_game public.session_games%rowtype;
  v_sess public.play_sessions%rowtype;
  v_uid uuid;
  v_before jsonb;
  v_has_score boolean;
begin
  select * into v_game from public.session_games where id = p_game_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  select * into v_sess from public.play_sessions where id = v_game.session_id for update;
  v_uid := public._bm_require_member(v_sess.club_id);
  if not public._bm_can_edit_game(v_sess, v_game, v_uid) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_game.status not in ('playing', 'finished') then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;
  if p_scores is null or jsonb_typeof(p_scores) <> 'array' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  v_before := jsonb_build_object('scores', v_game.scores, 'format', v_game.format);
  v_has_score := jsonb_array_length(coalesce(v_game.scores, '[]'::jsonb)) > 0;
  if p_format is not null and p_format <> 'null'::jsonb and p_format is distinct from v_game.format then
    if not public._bm_validate_formats(jsonb_build_array(p_format)) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    if not v_has_score then
      v_game.format := p_format;
      v_game.pending_format := null;
      v_game.pending_format_by := null;
    else
      update public.session_games
      set pending_format = p_format, pending_format_by = v_uid,
          updated_by = v_uid, updated_at = now()
      where id = p_game_id;
      return;
    end if;
  end if;
  insert into public.session_game_edits (game_id, edited_by, before, after, reason)
  values (p_game_id, v_uid, v_before, jsonb_build_object('scores', p_scores, 'format', v_game.format), null);
  update public.session_games
  set scores = p_scores, format = v_game.format, updated_by = v_uid, updated_at = now()
  where id = p_game_id;
end;
$$;

create or replace function public.court_finish(p_game_id uuid, p_scores jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_game public.session_games%rowtype;
  v_sess public.play_sessions%rowtype;
  v_uid uuid;
  v_u uuid;
  v_parts uuid[];
  v_winner smallint;
  v_t1 int := 0;
  v_t2 int := 0;
  e jsonb;
begin
  select * into v_game from public.session_games where id = p_game_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  select * into v_sess from public.play_sessions where id = v_game.session_id for update;
  v_uid := public._bm_require_member(v_sess.club_id);
  if not public._bm_can_edit_game(v_sess, v_game, v_uid)
     and not (v_sess.kiosk_enabled and public.is_club_member(v_sess.club_id)) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_game.status <> 'playing' then raise exception 'INVALID_STATE' using errcode = 'P0001'; end if;
  if p_scores is null or jsonb_typeof(p_scores) <> 'array' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  for e in select value from jsonb_array_elements(p_scores) loop
    if (e->>'t1')::int > (e->>'t2')::int then v_t1 := v_t1 + 1;
    elsif (e->>'t2')::int > (e->>'t1')::int then v_t2 := v_t2 + 1;
    end if;
  end loop;
  v_winner := case when v_t1 = v_t2 then null when v_t1 > v_t2 then 1 else 2 end;
  insert into public.session_game_edits (game_id, edited_by, before, after, reason)
  values (p_game_id, v_uid,
    jsonb_build_object('scores', v_game.scores, 'status', v_game.status),
    jsonb_build_object('scores', p_scores, 'status', 'finished', 'winner', v_winner), null);
  update public.session_games
  set status = 'finished', scores = p_scores, winner = v_winner, finished_at = now(),
      court_no = null, pending_format = null, pending_format_by = null,
      updated_by = v_uid, updated_at = now()
  where id = p_game_id;
  v_parts := public._bm_game_participants(v_game.team1, v_game.team2);
  foreach v_u in array v_parts loop
    update public.session_players
    set games_played = games_played + 1, consecutive_games = consecutive_games + 1
    where session_id = v_game.session_id and user_id = v_u and state <> 'out';
  end loop;
  perform public._bm_bump_state(v_game.session_id);
end;
$$;

create or replace function public.clear_court(p_game_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_game public.session_games%rowtype;
  v_sess public.play_sessions%rowtype;
  v_uid uuid;
  v_next boolean := false;
begin
  select * into v_game from public.session_games where id = p_game_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  select * into v_sess from public.play_sessions where id = v_game.session_id for update;
  v_uid := public._bm_require_member(v_sess.club_id);
  if public.is_club_admin(v_sess.club_id) or v_sess.kiosk_enabled then
    null;
  else
    select exists (
      select 1 from public.session_games g
      where g.session_id = v_sess.id and g.status = 'queued'
        and g.seq = (select min(seq) from public.session_games where session_id = v_sess.id and status = 'queued')
        and (v_uid = any (g.team1) or v_uid = any (g.team2))
    ) into v_next;
    if not v_next then raise exception 'FORBIDDEN' using errcode = 'P0001'; end if;
  end if;
  if v_game.status not in ('called', 'playing') then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;
  update public.session_games
  set status = 'void', court_no = null, finished_at = now(),
      updated_by = v_uid, updated_at = now()
  where id = p_game_id;
  perform public._bm_bump_state(v_game.session_id);
end;
$$;

create or replace function public.edit_locked_game(p_game_id uuid, p_scores jsonb, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_game public.session_games%rowtype;
  v_sess public.play_sessions%rowtype;
  v_uid uuid;
begin
  select * into v_game from public.session_games where id = p_game_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  select * into v_sess from public.play_sessions where id = v_game.session_id;
  v_uid := public._bm_require_admin(v_sess.club_id);
  if v_sess.locked_at is null and v_sess.status = 'open' then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;
  if nullif(btrim(coalesce(p_reason, '')), '') is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if p_scores is null or jsonb_typeof(p_scores) <> 'array' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  insert into public.session_game_edits (game_id, edited_by, before, after, reason)
  values (p_game_id, v_uid, jsonb_build_object('scores', v_game.scores),
          jsonb_build_object('scores', p_scores), p_reason);
  update public.session_games
  set scores = p_scores, updated_by = v_uid, updated_at = now()
  where id = p_game_id;
end;
$$;

create or replace function public.admin_block_court(p_session_id uuid, p_court_no int, p_blocked boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sess public.play_sessions%rowtype;
  v_new jsonb := '[]'::jsonb;
  e jsonb;
  found boolean := false;
begin
  select * into v_sess from public.play_sessions where id = p_session_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  perform public._bm_require_admin(v_sess.club_id);
  for e in select value from jsonb_array_elements(v_sess.courts) loop
    if (e->>'no')::int = p_court_no then
      e := e || jsonb_build_object('blocked', coalesce(p_blocked, true));
      found := true;
    end if;
    v_new := v_new || jsonb_build_array(e);
  end loop;
  if not found then raise exception 'VALIDATION_FAILED' using errcode = 'P0001'; end if;
  update public.play_sessions set courts = v_new where id = p_session_id;
  perform public._bm_bump_state(p_session_id);
end;
$$;

create or replace function public.admin_reorder(p_session_id uuid, p_game_ids uuid[])
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sess public.play_sessions%rowtype;
  v_uid uuid;
  i int;
begin
  select * into v_sess from public.play_sessions where id = p_session_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  v_uid := public._bm_require_admin(v_sess.club_id);
  if p_game_ids is null or cardinality(p_game_ids) = 0 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  for i in 1 .. cardinality(p_game_ids) loop
    update public.session_games
    set seq = i, updated_by = v_uid, updated_at = now()
    where id = p_game_ids[i] and session_id = p_session_id and status = 'queued';
  end loop;
  perform public._bm_bump_state(p_session_id);
end;
$$;

create or replace function public.admin_swap_player(p_game_id uuid, p_from_user uuid, p_to_user uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_game public.session_games%rowtype;
  v_sess public.play_sessions%rowtype;
  v_uid uuid;
  v_t1 uuid[];
  v_t2 uuid[];
begin
  select * into v_game from public.session_games where id = p_game_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  select * into v_sess from public.play_sessions where id = v_game.session_id;
  v_uid := public._bm_require_admin(v_sess.club_id);
  if v_game.status not in ('queued', 'called') then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from public.session_players
    where session_id = v_sess.id and user_id = p_to_user and state = 'in'
  ) then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;
  v_t1 := public._bm_uuid_array_replace(v_game.team1, p_from_user, p_to_user);
  v_t2 := public._bm_uuid_array_replace(v_game.team2, p_from_user, p_to_user);
  if v_t1 is not distinct from v_game.team1 and v_t2 is not distinct from v_game.team2 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  update public.session_games
  set team1 = v_t1, team2 = v_t2, source = 'manual', updated_by = v_uid, updated_at = now()
  where id = p_game_id;
  perform public._bm_bump_state(v_game.session_id);
end;
$$;

create or replace function public.admin_revert(p_game_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_game public.session_games%rowtype;
  v_sess public.play_sessions%rowtype;
  v_uid uuid;
  v_edit public.session_game_edits%rowtype;
begin
  select * into v_game from public.session_games where id = p_game_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  select * into v_sess from public.play_sessions where id = v_game.session_id;
  v_uid := public._bm_require_admin(v_sess.club_id);
  select * into v_edit from public.session_game_edits where game_id = p_game_id order by id desc limit 1;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  update public.session_games
  set scores = coalesce(v_edit.before->'scores', scores),
      format = coalesce(v_edit.before->'format', format),
      updated_by = v_uid, updated_at = now()
  where id = p_game_id;
  insert into public.session_game_edits (game_id, edited_by, before, after, reason)
  values (p_game_id, v_uid, v_edit.after, v_edit.before, 'admin_revert');
end;
$$;

-- ══════════════════════════════════════════════════════════════
-- 5. apply_session_dispatch (service_role) — 잠금·검증·배정만
-- ══════════════════════════════════════════════════════════════

create or replace function public.apply_session_dispatch(
  p_session_id uuid,
  p_games jsonb,
  p_state_version bigint
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sess public.play_sessions%rowtype;
  v_lock_key int;
  v_created int := 0;
  v_assigned int := 0;
  v_discarded int := 0;
  v_g jsonb;
  v_team1 uuid[];
  v_team2 uuid[];
  v_source text;
  v_qids uuid[];
  v_parts uuid[];
  v_busy boolean;
  v_gid uuid;
  v_seq int;
  v_qid uuid;
  v_free_courts int[];
  v_court int;
  i int;
  r record;
  v_uid uuid;
begin
  if p_session_id is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if p_games is null or jsonb_typeof(p_games) <> 'array' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  v_lock_key := hashtext('bm_session:' || p_session_id::text);
  perform pg_advisory_xact_lock(v_lock_key);

  select * into v_sess from public.play_sessions where id = p_session_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_sess.status <> 'open' then
    return jsonb_build_object('created', 0, 'assigned', 0, 'discarded', true, 'reason', 'closed');
  end if;
  if v_sess.state_version is distinct from p_state_version then
    return jsonb_build_object('created', 0, 'assigned', 0, 'discarded', true, 'reason', 'version');
  end if;

  for v_g in select value from jsonb_array_elements(p_games) loop
    begin
      v_team1 := array(select jsonb_array_elements_text(v_g->'team1')::uuid);
      v_team2 := array(select jsonb_array_elements_text(v_g->'team2')::uuid);
      v_source := coalesce(v_g->>'source', 'auto');
      if v_g ? 'queue_entry_ids' then
        v_qids := array(select jsonb_array_elements_text(v_g->'queue_entry_ids')::uuid);
      else
        v_qids := '{}'::uuid[];
      end if;
    exception when others then
      v_discarded := v_discarded + 1;
      continue;
    end;

    if cardinality(v_team1) <> 2 or cardinality(v_team2) <> 2
       or v_source not in ('auto','pair','four','manual') then
      v_discarded := v_discarded + 1;
      continue;
    end if;

    v_parts := v_team1 || v_team2;
    if (select count(distinct x) from unnest(v_parts) x) <> 4 then
      v_discarded := v_discarded + 1;
      continue;
    end if;

    -- 선수 중복(이미 코트/대기 게임) 또는 체크인 아님 → 후보 버림
    select exists (
      select 1 from unnest(v_parts) u
      where not exists (
        select 1 from public.session_players sp
        where sp.session_id = p_session_id and sp.user_id = u and sp.state = 'in'
      )
      or exists (
        select 1 from public.session_games g
        where g.session_id = p_session_id
          and g.status in ('queued','called','playing')
          and (u = any (g.team1) or u = any (g.team2))
      )
    ) into v_busy;
    if v_busy then
      v_discarded := v_discarded + 1;
      continue;
    end if;

    -- 큐 항목이 있으면 아직 unmatched인지
    if cardinality(v_qids) > 0 then
      if exists (
        select 1 from unnest(v_qids) qid
        where not exists (
          select 1 from public.session_queue q
          where q.id = qid and q.session_id = p_session_id and q.matched_game_id is null
        )
      ) then
        v_discarded := v_discarded + 1;
        continue;
      end if;
    end if;

    v_seq := public._bm_next_seq(p_session_id);
    insert into public.session_games (
      session_id, seq, status, team1, team2, format, source
    ) values (
      p_session_id, v_seq, 'queued', v_team1, v_team2, v_sess.default_format, v_source
    ) returning id into v_gid;

    foreach v_qid in array v_qids loop
      update public.session_queue
      set matched_game_id = v_gid
      where id = v_qid and matched_game_id is null;
    end loop;
    v_created := v_created + 1;
  end loop;

  -- 빈 코트 배정
  select array_agg((c->>'no')::int order by (c->>'no')::int)
  into v_free_courts
  from jsonb_array_elements(v_sess.courts) c
  where coalesce((c->>'blocked')::boolean, false) = false
    and not exists (
      select 1 from public.session_games g
      where g.session_id = p_session_id
        and g.court_no = (c->>'no')::int
        and g.status in ('called','playing')
    );

  if v_free_courts is not null then
    i := 1;
    for r in
      select * from public.session_games
      where session_id = p_session_id and status = 'queued'
      order by seq, id
    loop
      exit when i > cardinality(v_free_courts);
      v_court := v_free_courts[i];
      begin
        update public.session_games
        set status = 'called', court_no = v_court, called_at = now(), updated_at = now()
        where id = r.id and status = 'queued';
        if found then
          v_assigned := v_assigned + 1;
          i := i + 1;
          begin
            foreach v_uid in array public._bm_game_participants(r.team1, r.team2) loop
              perform public.enqueue_notification(
                v_uid, v_sess.club_id, 'bm.called',
                'notif.bm.called.title', 'notif.bm.called.body',
                jsonb_build_object('court_no', v_court, 'session_id', p_session_id, 'game_id', r.id),
                '/session/' || p_session_id::text,
                'bm.called:' || r.id::text,
                now()
              );
            end loop;
          exception when others then
            null;
          end;
        end if;
      exception when unique_violation then
        null;
      end;
    end loop;
  end if;

  update public.play_sessions
  set state_version = state_version + 1
  where id = p_session_id;

  return jsonb_build_object(
    'created', v_created,
    'assigned', v_assigned,
    'discarded_count', v_discarded,
    'discarded', false
  );
end;
$$;

revoke all on function public.apply_session_dispatch(uuid, jsonb, bigint)
  from public, anon, authenticated;
grant execute on function public.apply_session_dispatch(uuid, jsonb, bigint) to service_role;

-- 시간 초과만 (매칭 없음)
create or replace function public.process_session_timeouts(p_session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sess public.play_sessions%rowtype;
  v_call_timeout int;
  v_game_overtime int;
  v_recalled int := 0;
  r record;
  v_uid uuid;
begin
  select * into v_sess from public.play_sessions where id = p_session_id for update;
  if not found or v_sess.status <> 'open' then
    return jsonb_build_object('recalled', 0);
  end if;
  v_call_timeout := coalesce((v_sess.rules->>'call_timeout_min')::int, 3);
  v_game_overtime := coalesce((v_sess.rules->>'game_overtime_min')::int, 25);

  for r in
    select id from public.session_games
    where session_id = p_session_id and status = 'called'
      and called_at is not null
      and called_at < now() - make_interval(mins => v_call_timeout)
  loop
    update public.session_games
    set status = 'void', court_no = null, finished_at = now(), updated_at = now()
    where id = r.id;
    v_recalled := v_recalled + 1;
  end loop;

  for r in
    select g.id, g.started_at, g.team1, g.team2, g.court_no
    from public.session_games g
    where g.session_id = p_session_id and g.status = 'playing' and g.started_at is not null
  loop
    if r.started_at < now() - make_interval(mins => v_game_overtime) then
      begin
        foreach v_uid in array (r.team1 || r.team2) loop
          perform public.enqueue_notification(
            v_uid, v_sess.club_id, 'bm.overtime',
            'notif.bm.overtime.title', 'notif.bm.overtime.body',
            jsonb_build_object('court_no', r.court_no, 'session_id', p_session_id, 'game_id', r.id),
            '/session/' || p_session_id::text || '/game/' || r.id::text,
            'bm.overtime:' || r.id::text,
            now()
          );
        end loop;
      exception when others then
        null;
      end;
    end if;
  end loop;

  if v_recalled > 0 then
    perform public._bm_bump_state(p_session_id);
  end if;
  return jsonb_build_object('recalled', v_recalled);
end;
$$;
revoke all on function public.process_session_timeouts(uuid) from public, anon, authenticated;
grant execute on function public.process_session_timeouts(uuid) to service_role;

create or replace function public.invoke_session_dispatch(p_session_id uuid)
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
    from vault.decrypted_secrets ds where ds.name = 'session_dispatch_url' limit 1;
    select ds.decrypted_secret into v_bearer
    from vault.decrypted_secrets ds where ds.name = 'session_dispatch_bearer' limit 1;
  exception when others then
    return;
  end;
  if v_url is null or length(trim(v_url)) = 0 then return; end if;
  if v_bearer is null or length(trim(v_bearer)) = 0 then return; end if;

  v_headers := jsonb_build_object(
    'Content-Type', 'application/json',
    'Authorization', 'Bearer ' || v_bearer
  );
  begin
    perform net.http_post(
      url := v_url,
      headers := v_headers,
      body := jsonb_build_object('session_id', p_session_id)
    );
  exception when others then
    return;
  end;
end;
$$;
revoke all on function public.invoke_session_dispatch(uuid) from public, anon, authenticated;
grant execute on function public.invoke_session_dispatch(uuid) to service_role;

create or replace function public.tick_play_sessions()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v_n int := 0;
begin
  for r in
    select id from public.play_sessions
    where status = 'open' and auto_close_at is not null and auto_close_at <= now()
  loop
    update public.play_sessions
    set status = 'closed', closed_at = now(), locked_at = now(), display_token = null
    where id = r.id;
    v_n := v_n + 1;
  end loop;

  for r in select id from public.play_sessions where status = 'open' loop
    perform public.process_session_timeouts(r.id);
    -- 대기 큐가 남은 세션만 Edge 매칭 호출
    if exists (
      select 1 from public.session_queue q
      where q.session_id = r.id and q.matched_game_id is null
    ) or exists (
      select 1 from public.session_games g
      where g.session_id = r.id and g.status = 'queued'
    ) then
      perform public.invoke_session_dispatch(r.id);
    end if;
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;
revoke all on function public.tick_play_sessions() from public, anon, authenticated;
grant execute on function public.tick_play_sessions() to service_role;

do $cron$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    begin
      perform cron.unschedule(j.jobid)
      from cron.job j where j.jobname = 'tick-play-sessions-every-30s';
    exception when others then null;
    end;
    perform cron.schedule(
      'tick-play-sessions-every-30s',
      '30 seconds',
      $job$select public.tick_play_sessions()$job$
    );
  end if;
exception when others then null;
end;
$cron$;

-- ══════════════════════════════════════════════════════════════
-- 6. Realtime
-- ══════════════════════════════════════════════════════════════

drop policy if exists session_board_channel_select on realtime.messages;
create policy session_board_channel_select on realtime.messages
  for select to authenticated
  using (
    coalesce((
      select public.is_club_member(s.club_id)
      from public.play_sessions s
      where s.id = case
        when realtime.topic() ~ '^session:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:board$'
          then substring(realtime.topic() from 9 for 36)::uuid
      end
    ), false)
  );

drop policy if exists session_board_channel_insert on realtime.messages;
create policy session_board_channel_insert on realtime.messages
  for insert to authenticated
  with check (
    realtime.messages.extension in ('broadcast', 'presence')
    and coalesce((
      select public.is_club_member(s.club_id)
      from public.play_sessions s
      where s.id = case
        when realtime.topic() ~ '^session:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:board$'
          then substring(realtime.topic() from 9 for 36)::uuid
      end
    ), false)
  );

do $pub$
begin
  begin alter publication supabase_realtime add table public.play_sessions;
  exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.session_players;
  exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.session_queue;
  exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.session_games;
  exception when duplicate_object then null; end;
end;
$pub$;

-- ══════════════════════════════════════════════════════════════
-- 7. 명부 병합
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
    ('session_game_edits', 'edited_by')
$$;
revoke execute on function public.merge_member_reference_targets() from public, anon, authenticated;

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
    ('session_players', 'user_id')
$$;
revoke execute on function public.merge_member_composite_key_targets() from public, anon, authenticated;

create or replace function public.merge_member_array_targets()
returns table(table_name text, column_name text)
language sql
immutable
as $$
  values
    ('session_queue', 'user_ids'),
    ('session_games', 'team1'),
    ('session_games', 'team2')
$$;
revoke execute on function public.merge_member_array_targets() from public, anon, authenticated;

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

revoke all on function public.open_session(jsonb) from public, anon, authenticated;
revoke all on function public.close_session(uuid) from public, anon, authenticated;
revoke all on function public.check_in(uuid, uuid) from public, anon, authenticated;
revoke all on function public.check_out(uuid, uuid) from public, anon, authenticated;
revoke all on function public.set_resting(uuid, boolean) from public, anon, authenticated;
revoke all on function public.enqueue(uuid, text, uuid[], text) from public, anon, authenticated;
revoke all on function public.leave_queue(uuid) from public, anon, authenticated;
revoke all on function public.court_start(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.confirm_format_change(uuid) from public, anon, authenticated;
revoke all on function public.update_score(uuid, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.court_finish(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.clear_court(uuid) from public, anon, authenticated;
revoke all on function public.edit_locked_game(uuid, jsonb, text) from public, anon, authenticated;
revoke all on function public.admin_block_court(uuid, int, boolean) from public, anon, authenticated;
revoke all on function public.admin_reorder(uuid, uuid[]) from public, anon, authenticated;
revoke all on function public.admin_swap_player(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.admin_revert(uuid) from public, anon, authenticated;

grant execute on function public.open_session(jsonb) to authenticated;
grant execute on function public.close_session(uuid) to authenticated;
grant execute on function public.check_in(uuid, uuid) to authenticated;
grant execute on function public.check_out(uuid, uuid) to authenticated;
grant execute on function public.set_resting(uuid, boolean) to authenticated;
grant execute on function public.enqueue(uuid, text, uuid[], text) to authenticated;
grant execute on function public.leave_queue(uuid) to authenticated;
grant execute on function public.court_start(uuid, jsonb) to authenticated;
grant execute on function public.confirm_format_change(uuid) to authenticated;
grant execute on function public.update_score(uuid, jsonb, jsonb) to authenticated;
grant execute on function public.court_finish(uuid, jsonb) to authenticated;
grant execute on function public.clear_court(uuid) to authenticated;
grant execute on function public.edit_locked_game(uuid, jsonb, text) to authenticated;
grant execute on function public.admin_block_court(uuid, int, boolean) to authenticated;
grant execute on function public.admin_reorder(uuid, uuid[]) to authenticated;
grant execute on function public.admin_swap_player(uuid, uuid, uuid) to authenticated;
grant execute on function public.admin_revert(uuid) to authenticated;

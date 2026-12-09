-- T-032: 편짜기·경기·레이팅 스키마 (docs/04 §4·5)
-- 번호 0041: main 0040_push_dispatch_cron 이후

-- ── 편짜기 ─────────────────────────────────────────────────
create table public.team_sheets (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events on delete cascade,
  club_id uuid not null references public.clubs on delete cascade,
  kind text not null check (kind in ('jokgu_teams', 'golf_groups')),
  mode text not null check (mode in ('auto', 'manual', 'draft')),
  team_count int not null check (team_count between 2 and 8),
  seed int,
  constraints jsonb not null default '[]'::jsonb,
  status text not null default 'editing' check (status in ('editing', 'final')),
  version int not null default 1,
  created_by uuid not null references public.profiles,
  updated_by uuid references public.profiles,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index team_sheets_event_idx on public.team_sheets (event_id);

create table public.team_slots (
  sheet_id uuid not null references public.team_sheets on delete cascade,
  user_id uuid not null references public.profiles,
  team_no int not null,
  is_captain boolean not null default false,
  primary key (sheet_id, user_id)
);

create or replace function public.can_make_teams(p_event uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when e.id is null then false
    when public.is_club_admin(e.club_id) then true
    when s.team_making_policy = 'all_members' then public.is_club_member(e.club_id)
    when s.team_making_policy = 'admins_and_facilitators' then
      exists (
        select 1 from public.event_facilitators f
        where f.event_id = e.id and f.user_id = auth.uid()
      )
      or exists (
        select 1 from public.club_members m
        where m.club_id = e.club_id
          and m.user_id = auth.uid()
          and m.status = 'active'
          and m.is_facilitator
      )
    else false
  end
  from public.events e
  join public.club_settings s on s.club_id = e.club_id
  where e.id = p_event;
$$;

-- ── 경기·확인 ──────────────────────────────────────────────
create table public.matches (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs on delete cascade,
  sport public.sport_code not null,
  event_id uuid references public.events on delete set null,
  team_sheet_id uuid references public.team_sheets on delete set null,
  played_at timestamptz not null,
  status public.match_status not null default 'pending',
  entered_by uuid not null references public.profiles,
  entered_as_admin boolean not null default false,
  idempotency_key uuid unique,
  confirmed_at timestamptz,
  auto_confirm_at timestamptz,
  local_rules_applied jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index matches_club_sport_played_idx on public.matches (club_id, sport, played_at desc);
create index matches_pending_auto_confirm_idx
  on public.matches (status, auto_confirm_at)
  where status = 'pending';

create table public.match_participants (
  match_id uuid not null references public.matches on delete cascade,
  user_id uuid not null references public.profiles,
  side int not null,
  result numeric,
  primary key (match_id, user_id)
);

create table public.jokgu_sets (
  match_id uuid not null references public.matches on delete cascade,
  set_no int not null,
  side1 int not null check (side1 >= 0),
  side2 int not null check (side2 >= 0),
  primary key (match_id, set_no)
);

create table public.match_confirmations (
  match_id uuid not null references public.matches on delete cascade,
  user_id uuid not null references public.profiles,
  action text not null check (action in ('confirm', 'dispute')),
  reason text,
  created_at timestamptz not null default now(),
  primary key (match_id, user_id)
);

create table public.match_disputes (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches on delete cascade,
  opened_by uuid not null references public.profiles,
  reason text not null,
  resolved_by uuid references public.profiles,
  resolution text check (resolution in ('upheld', 'corrected', 'voided')),
  resolved_at timestamptz
);

create table public.seasons (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs on delete cascade,
  name text not null,
  starts_on date not null,
  ends_on date not null,
  closed_at timestamptz,
  final_standings jsonb
);

create table public.player_ratings (
  club_id uuid not null references public.clubs on delete cascade,
  user_id uuid not null references public.profiles,
  metric public.rating_metric not null,
  value numeric not null,
  games int not null default 0,
  provisional boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (club_id, user_id, metric)
);

create table public.rating_events (
  id bigserial primary key,
  club_id uuid not null,
  user_id uuid not null,
  metric public.rating_metric not null,
  match_id uuid not null references public.matches on delete cascade,
  before numeric not null,
  delta numeric not null,
  after numeric not null,
  created_at timestamptz not null default now()
);
create index rating_events_user_metric_idx
  on public.rating_events (club_id, user_id, metric, created_at);

create trigger team_sheets_set_updated_at
before update on public.team_sheets
for each row execute function public.set_updated_at();

create trigger matches_set_updated_at
before update on public.matches
for each row execute function public.set_updated_at();

-- ── Elo 헬퍼 (packages/core/rating/elo.ts 와 동일) ──────────
create or replace function public._elo_expected(p_us numeric, p_them numeric)
returns numeric
language sql
immutable
as $$
  select 1::numeric / (1::numeric + power(10::numeric, (p_them - p_us) / 400::numeric));
$$;

create or replace function public._elo_k(p_games int)
returns numeric
language sql
immutable
as $$
  select case when p_games < 10 then 40::numeric else 24::numeric end;
$$;

create or replace function public._elo_margin_weight(
  p_match_id uuid,
  p_points_per_set int,
  p_sets_to_win int
)
returns numeric
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_diff numeric;
  v_denom numeric;
begin
  select coalesce(sum(side1 - side2), 0) into v_diff
  from public.jokgu_sets
  where match_id = p_match_id;

  v_denom := greatest(p_points_per_set, 1) * greatest(p_sets_to_win, 1);
  return 0.5 + 0.5 * least(1::numeric, abs(v_diff) / v_denom);
end;
$$;

create or replace function public.apply_match_rating(p_match_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_match public.matches%rowtype;
  v_settings public.club_settings%rowtype;
  v_side1_avg numeric;
  v_side2_avg numeric;
  v_margin numeric := 1;
  r record;
  v_before numeric;
  v_games int;
  v_delta numeric;
  v_after numeric;
  v_e numeric;
  v_s numeric;
  v_k numeric;
  v_team_avg numeric;
  v_opp_avg numeric;
begin
  select * into v_match from public.matches where id = p_match_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_match.status is distinct from 'confirmed' then
    return;
  end if;
  if v_match.sport is distinct from 'jokgu' then
    return; -- 골프 핸디캡은 T-041
  end if;

  -- 동시 확정·rebuild와 레이팅 경합 방지 (클럽+metric 단위 트랜잭션 잠금)
  perform pg_advisory_xact_lock(
    hashtextextended(v_match.club_id::text || ':elo', 0)
  );

  -- 이미 반영된 경기는 건너뜀 (rebuild가 먼저 지움)
  if exists (
    select 1 from public.rating_events re where re.match_id = p_match_id and re.metric = 'elo'
  ) then
    return;
  end if;

  select * into v_settings from public.club_settings where club_id = v_match.club_id;

  select avg(coalesce(pr.value, 1500)) into v_side1_avg
  from public.match_participants mp
  left join public.player_ratings pr
    on pr.club_id = v_match.club_id and pr.user_id = mp.user_id and pr.metric = 'elo'
  where mp.match_id = p_match_id and mp.side = 1;

  select avg(coalesce(pr.value, 1500)) into v_side2_avg
  from public.match_participants mp
  left join public.player_ratings pr
    on pr.club_id = v_match.club_id and pr.user_id = mp.user_id and pr.metric = 'elo'
  where mp.match_id = p_match_id and mp.side = 2;

  if exists (select 1 from public.jokgu_sets where match_id = p_match_id) then
    v_margin := public._elo_margin_weight(
      p_match_id,
      coalesce(v_settings.jokgu_points_per_set, 15),
      coalesce(v_settings.jokgu_sets_to_win, 2)
    );
  end if;

  for r in
    select mp.user_id, mp.side, mp.result
    from public.match_participants mp
    where mp.match_id = p_match_id
  loop
    select coalesce(pr.value, 1500), coalesce(pr.games, 0)
      into v_before, v_games
    from (select 1) _
    left join public.player_ratings pr
      on pr.club_id = v_match.club_id and pr.user_id = r.user_id and pr.metric = 'elo';

    if r.side = 1 then
      v_team_avg := v_side1_avg;
      v_opp_avg := v_side2_avg;
    else
      v_team_avg := v_side2_avg;
      v_opp_avg := v_side1_avg;
    end if;

    v_e := public._elo_expected(v_team_avg, v_opp_avg);
    v_s := coalesce(r.result, 0);
    v_k := public._elo_k(v_games);
    v_delta := round(v_k * (v_s - v_e) * v_margin, 1);
    v_after := v_before + v_delta;

    insert into public.rating_events (club_id, user_id, metric, match_id, before, delta, after)
    values (v_match.club_id, r.user_id, 'elo', p_match_id, v_before, v_delta, v_after);

    insert into public.player_ratings as pr (club_id, user_id, metric, value, games, provisional, updated_at)
    values (
      v_match.club_id, r.user_id, 'elo', v_after, v_games + 1,
      (v_games + 1) < 10, now()
    )
    on conflict (club_id, user_id, metric) do update
      set value = excluded.value,
          games = excluded.games,
          provisional = excluded.provisional,
          updated_at = now();
  end loop;
end;
$$;

create or replace function public.rebuild_ratings(p_club_id uuid, p_metric public.rating_metric default 'elo')
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
begin
  if p_metric is distinct from 'elo' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  -- apply_match_rating과 동일 키로 직렬화 (중첩 호출 시 같은 트랜잭션에서 재진입 가능)
  perform pg_advisory_xact_lock(
    hashtextextended(p_club_id::text || ':' || p_metric::text, 0)
  );

  delete from public.rating_events
  where club_id = p_club_id and metric = p_metric;

  delete from public.player_ratings
  where club_id = p_club_id and metric = p_metric;

  for r in
    select m.id
    from public.matches m
    where m.club_id = p_club_id
      and m.sport = 'jokgu'
      and m.status = 'confirmed'
    order by m.played_at asc, m.created_at asc, m.id asc
  loop
    perform public.apply_match_rating(r.id);
  end loop;
end;
$$;

create or replace function public.on_match_confirmed_before()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'confirmed' and old.status is distinct from 'confirmed' then
    new.confirmed_at := coalesce(new.confirmed_at, now());
  end if;
  return new;
end;
$$;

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
    end if;
    return null;
  end if;
  if new.status = 'confirmed' and old.status is distinct from 'confirmed' then
    perform public.apply_match_rating(new.id);
    -- award_xp / feed_items: T-050 이후
  end if;
  return null;
end;
$$;

create or replace function public.on_match_insert_before()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'confirmed' then
    new.confirmed_at := coalesce(new.confirmed_at, now());
  end if;
  return new;
end;
$$;

create trigger matches_on_confirmed_before
before update on public.matches
for each row execute function public.on_match_confirmed_before();

create trigger matches_on_insert_before
before insert on public.matches
for each row execute function public.on_match_insert_before();

create trigger matches_on_confirmed_after
after update on public.matches
for each row execute function public.on_match_confirmed_after();

create trigger matches_on_insert_after
after insert on public.matches
for each row execute function public.on_match_confirmed_after();

-- ── save_team_sheet ────────────────────────────────────────
create or replace function public.save_team_sheet(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_sheet_id uuid := nullif(p_payload->>'sheet_id', '')::uuid;
  v_event_id uuid := (p_payload->>'event_id')::uuid;
  v_expected int := coalesce((p_payload->>'expected_version')::int, 1);
  v_club uuid;
  v_version int;
  v_slot jsonb;
begin
  if v_uid is null then
    raise exception 'UNAUTHORIZED' using errcode = 'P0001';
  end if;
  if v_event_id is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if not public.can_make_teams(v_event_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  select club_id into v_club from public.events where id = v_event_id;
  if v_club is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;

  if v_sheet_id is null then
    insert into public.team_sheets (
      event_id, club_id, kind, mode, team_count, seed, constraints, created_by, updated_by
    ) values (
      v_event_id,
      v_club,
      coalesce(p_payload->>'kind', 'jokgu_teams'),
      coalesce(p_payload->>'mode', 'manual'),
      coalesce((p_payload->>'team_count')::int, 2),
      nullif(p_payload->>'seed', '')::int,
      coalesce(p_payload->'constraints', '[]'::jsonb),
      v_uid,
      v_uid
    )
    returning id, version into v_sheet_id, v_version;
  else
    update public.team_sheets s
    set kind = coalesce(p_payload->>'kind', s.kind),
        mode = coalesce(p_payload->>'mode', s.mode),
        team_count = coalesce((p_payload->>'team_count')::int, s.team_count),
        seed = coalesce(nullif(p_payload->>'seed', '')::int, s.seed),
        constraints = coalesce(p_payload->'constraints', s.constraints),
        version = s.version + 1,
        updated_by = v_uid,
        updated_at = now()
    where s.id = v_sheet_id
      and s.event_id = v_event_id
      and s.version = v_expected
    returning s.id, s.version into v_sheet_id, v_version;

    if v_sheet_id is null then
      if exists (select 1 from public.team_sheets where id = (p_payload->>'sheet_id')::uuid) then
        raise exception 'CONFLICT_VERSION' using errcode = 'P0001';
      end if;
      raise exception 'NOT_FOUND' using errcode = 'P0001';
    end if;

    delete from public.team_slots where sheet_id = v_sheet_id;
  end if;

  for v_slot in select * from jsonb_array_elements(coalesce(p_payload->'slots', '[]'::jsonb))
  loop
    insert into public.team_slots (sheet_id, user_id, team_no, is_captain)
    values (
      v_sheet_id,
      (v_slot->>'user_id')::uuid,
      (v_slot->>'team_no')::int,
      coalesce((v_slot->>'is_captain')::boolean, false)
    );
  end loop;

  return jsonb_build_object('sheet_id', v_sheet_id, 'version', v_version);
end;
$$;

create or replace function public.finalize_team_sheet(p_sheet_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event uuid;
begin
  select event_id into v_event from public.team_sheets where id = p_sheet_id;
  if v_event is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.can_make_teams(v_event) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  update public.team_sheets
  set status = 'final', updated_by = auth.uid(), updated_at = now(), version = version + 1
  where id = p_sheet_id;
end;
$$;

-- ── RLS ────────────────────────────────────────────────────
alter table public.team_sheets enable row level security;
alter table public.team_slots enable row level security;
alter table public.matches enable row level security;
alter table public.match_participants enable row level security;
alter table public.jokgu_sets enable row level security;
alter table public.match_confirmations enable row level security;
alter table public.match_disputes enable row level security;
alter table public.seasons enable row level security;
alter table public.player_ratings enable row level security;
alter table public.rating_events enable row level security;

create policy team_sheets_select on public.team_sheets
  for select using (public.is_club_member(club_id));
create policy team_sheets_insert on public.team_sheets
  for insert with check (public.can_make_teams(event_id));
create policy team_sheets_update on public.team_sheets
  for update using (public.can_make_teams(event_id));

create policy team_slots_select on public.team_slots
  for select using (
    exists (
      select 1 from public.team_sheets s
      where s.id = sheet_id and public.is_club_member(s.club_id)
    )
  );
create policy team_slots_write on public.team_slots
  for all using (
    exists (
      select 1 from public.team_sheets s
      where s.id = sheet_id and public.can_make_teams(s.event_id)
    )
  )
  with check (
    exists (
      select 1 from public.team_sheets s
      where s.id = sheet_id and public.can_make_teams(s.event_id)
    )
  );

create policy matches_select on public.matches
  for select using (public.is_club_member(club_id));
create policy matches_insert on public.matches
  for insert with check (
    public.is_club_member(club_id) and entered_by = auth.uid()
  );
create policy matches_update_pending on public.matches
  for update using (
    status = 'pending'
    and (entered_by = auth.uid() or public.is_club_admin(club_id))
  )
  with check (status in ('pending', 'void', 'confirmed', 'disputed'));

create policy match_participants_select on public.match_participants
  for select using (
    exists (
      select 1 from public.matches m
      where m.id = match_id and public.is_club_member(m.club_id)
    )
  );
create policy match_participants_write on public.match_participants
  for all using (
    exists (
      select 1 from public.matches m
      where m.id = match_id
        and public.is_club_member(m.club_id)
        and (
          public.is_club_admin(m.club_id)
          or m.entered_by = auth.uid()
          or user_id = auth.uid()
        )
        and m.status in ('draft', 'pending')
    )
  )
  with check (
    exists (
      select 1 from public.matches m
      where m.id = match_id
        and public.is_club_member(m.club_id)
        and (
          public.is_club_admin(m.club_id)
          or m.entered_by = auth.uid()
          or user_id = auth.uid()
        )
        and m.status in ('draft', 'pending')
    )
  );

create policy jokgu_sets_select on public.jokgu_sets
  for select using (
    exists (
      select 1 from public.matches m
      where m.id = match_id and public.is_club_member(m.club_id)
    )
  );
create policy jokgu_sets_write on public.jokgu_sets
  for all using (
    exists (
      select 1 from public.matches m
      where m.id = match_id
        and (m.entered_by = auth.uid() or public.is_club_admin(m.club_id))
        and m.status in ('draft', 'pending')
    )
  )
  with check (
    exists (
      select 1 from public.matches m
      where m.id = match_id
        and (m.entered_by = auth.uid() or public.is_club_admin(m.club_id))
        and m.status in ('draft', 'pending')
    )
  );

create policy match_confirmations_select on public.match_confirmations
  for select using (
    exists (
      select 1 from public.matches m
      where m.id = match_id and public.is_club_member(m.club_id)
    )
  );
create policy match_confirmations_insert on public.match_confirmations
  for insert with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.matches m
      where m.id = match_id and public.is_club_member(m.club_id)
    )
  );

create policy match_disputes_select on public.match_disputes
  for select using (
    exists (
      select 1 from public.matches m
      where m.id = match_id and public.is_club_member(m.club_id)
    )
  );

create policy seasons_select on public.seasons
  for select using (public.is_club_member(club_id));
create policy seasons_admin_write on public.seasons
  for all using (public.is_club_admin(club_id))
  with check (public.is_club_admin(club_id));

create policy player_ratings_select on public.player_ratings
  for select using (public.is_club_member(club_id));
-- P6: 쓰기 정책 없음

create policy rating_events_select on public.rating_events
  for select using (public.is_club_member(club_id));
-- P6: 쓰기 정책 없음

-- ── grants (SELECT only — 쓰기는 RPC/security definer) ─────
revoke all on table public.team_sheets from public, anon, authenticated;
revoke all on table public.team_slots from public, anon, authenticated;
revoke all on table public.matches from public, anon, authenticated;
revoke all on table public.match_participants from public, anon, authenticated;
revoke all on table public.jokgu_sets from public, anon, authenticated;
revoke all on table public.match_confirmations from public, anon, authenticated;
revoke all on table public.match_disputes from public, anon, authenticated;
revoke all on table public.seasons from public, anon, authenticated;
revoke all on table public.player_ratings from public, anon, authenticated;
revoke all on table public.rating_events from public, anon, authenticated;

grant select on table public.team_sheets to authenticated;
grant select on table public.team_slots to authenticated;
grant select on table public.matches to authenticated;
grant select on table public.match_participants to authenticated;
grant select on table public.jokgu_sets to authenticated;
grant select on table public.match_confirmations to authenticated;
grant select on table public.match_disputes to authenticated;
grant select on table public.seasons to authenticated;
grant select on table public.player_ratings to authenticated;
grant select on table public.rating_events to authenticated;

-- 함수 grants (트리거·내부 Elo 헬퍼는 클라이언트 비공개)
revoke all on function public.can_make_teams(uuid) from public, anon, authenticated;
revoke all on function public.save_team_sheet(jsonb) from public, anon, authenticated;
revoke all on function public.finalize_team_sheet(uuid) from public, anon, authenticated;
revoke all on function public.apply_match_rating(uuid) from public, anon, authenticated;
revoke all on function public.rebuild_ratings(uuid, public.rating_metric) from public, anon, authenticated;
revoke all on function public._elo_expected(numeric, numeric) from public, anon, authenticated;
revoke all on function public._elo_k(int) from public, anon, authenticated;
revoke all on function public._elo_margin_weight(uuid, int, int) from public, anon, authenticated;
revoke all on function public.on_match_confirmed_before() from public, anon, authenticated;
revoke all on function public.on_match_confirmed_after() from public, anon, authenticated;
revoke all on function public.on_match_insert_before() from public, anon, authenticated;

grant execute on function public.can_make_teams(uuid) to authenticated, service_role;
grant execute on function public.save_team_sheet(jsonb) to authenticated;
grant execute on function public.finalize_team_sheet(uuid) to authenticated;
grant execute on function public.apply_match_rating(uuid) to service_role;
grant execute on function public.rebuild_ratings(uuid, public.rating_metric) to service_role;

-- merge 대상: 새 profiles FK 열 (TC-DB-RS-04)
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
    ('player_ratings', 'user_id')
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
    ('player_ratings', 'user_id')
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
          memo = case when f.paid and not t.paid then f.memo when t.paid and not f.paid then t.memo else coalesce(t.memo, f.memo) end,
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

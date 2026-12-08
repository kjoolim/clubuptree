-- T-020: 일정·참석·출석·공지 스키마 + upsert_event (docs/04 §3, FR-A04)
-- 번호 0021: main의 0020_table_grants 이후 (0020이 먼저 적용돼도 out-of-order 없음)

create table public.events (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs on delete cascade,
  kind text not null default 'regular' check (kind in ('regular', 'tournament', 'social')),
  handicap_policy_id uuid,
  title text not null,
  starts_at timestamptz not null,
  ends_at timestamptz,
  place_name text,
  place_url text,
  capacity int,
  rsvp_deadline timestamptz,
  recurrence text,
  series_id uuid,
  qr_secret text,
  created_by uuid not null references public.profiles,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index events_club_starts_idx on public.events (club_id, starts_at);

create table public.event_facilitators (
  event_id uuid references public.events on delete cascade,
  user_id uuid references public.profiles,
  primary key (event_id, user_id)
);

create table public.event_rsvps (
  event_id uuid references public.events on delete cascade,
  user_id uuid references public.profiles,
  status public.rsvp_status not null,
  waitlist_pos int,
  responded_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

create table public.event_guest_rsvps (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events on delete cascade,
  guest_name text not null,
  status public.rsvp_status not null,
  token_hash text not null,
  created_at timestamptz not null default now()
);

create table public.attendance (
  event_id uuid references public.events on delete cascade,
  user_id uuid references public.profiles,
  method text not null check (method in ('admin', 'qr')),
  checked_by uuid references public.profiles,
  checked_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

create table public.no_shows (
  event_id uuid references public.events on delete cascade,
  user_id uuid references public.profiles,
  primary key (event_id, user_id)
);

create table public.notices (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs on delete cascade,
  title text not null,
  body text not null,
  pinned boolean not null default false,
  created_by uuid not null references public.profiles,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.notice_reads (
  notice_id uuid references public.notices on delete cascade,
  user_id uuid references public.profiles,
  read_at timestamptz not null default now(),
  primary key (notice_id, user_id)
);

create trigger events_set_updated_at
before update on public.events
for each row execute function public.set_updated_at();

create trigger notices_set_updated_at
before update on public.notices
for each row execute function public.set_updated_at();

alter table public.events enable row level security;
alter table public.event_facilitators enable row level security;
alter table public.event_rsvps enable row level security;
alter table public.event_guest_rsvps enable row level security;
alter table public.attendance enable row level security;
alter table public.no_shows enable row level security;
alter table public.notices enable row level security;
alter table public.notice_reads enable row level security;

-- P1 회원 읽기
create policy events_select_member on public.events
  for select using (public.is_club_member(club_id));
create policy event_facilitators_select_member on public.event_facilitators
  for select using (
    exists (
      select 1 from public.events e
      where e.id = event_id and public.is_club_member(e.club_id)
    )
  );
create policy event_rsvps_select_member on public.event_rsvps
  for select using (
    exists (
      select 1 from public.events e
      where e.id = event_id and public.is_club_member(e.club_id)
    )
  );
create policy attendance_select_member on public.attendance
  for select using (
    exists (
      select 1 from public.events e
      where e.id = event_id and public.is_club_member(e.club_id)
    )
  );
create policy no_shows_select_member on public.no_shows
  for select using (
    exists (
      select 1 from public.events e
      where e.id = event_id and public.is_club_member(e.club_id)
    )
  );
create policy notices_select_member on public.notices
  for select using (public.is_club_member(club_id));

-- P2 운영진 쓰기 (events/notices) — 상세는 RPC
create policy events_write_admin on public.events
  for all using (public.is_club_admin(club_id))
  with check (public.is_club_admin(club_id));
create policy notices_write_admin on public.notices
  for all using (public.is_club_admin(club_id))
  with check (public.is_club_admin(club_id));

-- P3 본인 RSVP / notice_reads
create policy event_rsvps_own on public.event_rsvps
  for all using (user_id = auth.uid())
  with check (user_id = auth.uid());
create policy notice_reads_own on public.notice_reads
  for all using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- 클라이언트 직접 쓰기 없음(upsert_event/rsvp/confirm_attendance RPC). SELECT만 명시.
revoke all on table public.events from public, anon, authenticated;
revoke all on table public.event_facilitators from public, anon, authenticated;
revoke all on table public.event_rsvps from public, anon, authenticated;
revoke all on table public.event_guest_rsvps from public, anon, authenticated;
revoke all on table public.attendance from public, anon, authenticated;
revoke all on table public.no_shows from public, anon, authenticated;
revoke all on table public.notices from public, anon, authenticated;
revoke all on table public.notice_reads from public, anon, authenticated;
grant select on public.events to authenticated;
grant select on public.event_facilitators to authenticated;
grant select on public.event_rsvps to authenticated;
grant select on public.attendance to authenticated;
grant select on public.no_shows to authenticated;
grant select on public.notices to authenticated;
grant select on public.notice_reads to authenticated;

-- RRULE FREQ=WEEKLY;BYDAY=.. → 향후 12주 starts_at 목록 (클럽 타임존 Asia/Seoul 기준 시각 유지)
create or replace function public.expand_weekly_rrule(
  p_starts_at timestamptz,
  p_rrule text,
  p_count int default 12
)
returns timestamptz[]
language plpgsql
immutable
as $$
declare
  v_byday text;
  v_dow int;
  v_target int;
  v_cursor date;
  v_time time;
  v_tz text := 'Asia/Seoul';
  v_local timestamp;
  v_out timestamptz[] := '{}';
  v_i int := 0;
  v_map jsonb := '{"MO":1,"TU":2,"WE":3,"TH":4,"FR":5,"SA":6,"SU":0}'::jsonb;
begin
  if p_rrule is null or p_rrule !~* 'FREQ=WEEKLY' then
    return array[p_starts_at];
  end if;
  v_byday := upper(substring(p_rrule from 'BYDAY=([A-Z]{2})'));
  if v_byday is null or not v_map ? v_byday then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  v_target := (v_map ->> v_byday)::int;
  v_local := p_starts_at at time zone v_tz;
  v_time := v_local::time;
  v_cursor := v_local::date;
  v_dow := extract(dow from v_cursor)::int;
  if v_dow <> v_target then
    v_cursor := v_cursor + ((v_target - v_dow + 7) % 7);
  end if;
  while v_i < greatest(p_count, 1) loop
    v_out := v_out || ((v_cursor::timestamp + v_time) at time zone v_tz);
    v_cursor := v_cursor + 7;
    v_i := v_i + 1;
  end loop;
  return v_out;
end;
$$;

create or replace function public.upsert_event(p_event jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid := nullif(p_event->>'id', '')::uuid;
  v_club uuid := (p_event->>'club_id')::uuid;
  v_title text := nullif(trim(p_event->>'title'), '');
  v_starts timestamptz := (p_event->>'starts_at')::timestamptz;
  v_ends timestamptz := nullif(p_event->>'ends_at', '')::timestamptz;
  v_kind text := coalesce(nullif(p_event->>'kind', ''), 'regular');
  v_place text := nullif(p_event->>'place_name', '');
  v_place_url text := nullif(p_event->>'place_url', '');
  v_capacity int := nullif(p_event->>'capacity', '')::int;
  v_deadline timestamptz := nullif(p_event->>'rsvp_deadline', '')::timestamptz;
  v_recurrence text := nullif(p_event->>'recurrence', '');
  v_series uuid;
  v_starts_list timestamptz[];
  v_s timestamptz;
  v_first uuid;
  v_dur interval;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if v_club is null or v_title is null or v_starts is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if v_kind not in ('regular', 'tournament', 'social') then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(v_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  if v_id is not null then
    update public.events
    set title = v_title,
        starts_at = v_starts,
        ends_at = v_ends,
        kind = v_kind,
        place_name = v_place,
        place_url = v_place_url,
        capacity = v_capacity,
        rsvp_deadline = v_deadline,
        recurrence = v_recurrence,
        updated_at = now()
    where id = v_id and club_id = v_club;
    if not found then
      raise exception 'NOT_FOUND' using errcode = 'P0001';
    end if;
    return v_id;
  end if;

  v_dur := case when v_ends is not null then v_ends - v_starts else null end;
  v_starts_list := public.expand_weekly_rrule(v_starts, v_recurrence, 12);
  v_series := case when cardinality(v_starts_list) > 1 then gen_random_uuid() else null end;

  foreach v_s in array v_starts_list loop
    insert into public.events (
      club_id, kind, title, starts_at, ends_at, place_name, place_url,
      capacity, rsvp_deadline, recurrence, series_id, qr_secret, created_by
    ) values (
      v_club, v_kind, v_title, v_s,
      case when v_dur is null then null else v_s + v_dur end,
      v_place, v_place_url, v_capacity,
      case
        when v_deadline is null then null
        else v_s - (v_starts - v_deadline)
      end,
      v_recurrence, v_series,
      encode(extensions.gen_random_bytes(16), 'hex'),
      v_uid
    )
    returning id into v_id;
    if v_first is null then
      v_first := v_id;
    end if;
  end loop;

  return v_first;
end;
$$;

-- 새 profiles FK 열을 merge 목록·복합키 처리에 반영 (0009는 이미 머지됨 → 여기서 교체)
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
    ('notice_reads', 'user_id')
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
      update public.club_members f
      set user_id = p_to
      where f.user_id = p_from
        and not exists (
          select 1 from public.club_members t
          where t.club_id = f.club_id and t.user_id = p_to
        );
      delete from public.club_members where user_id = p_from;
    elsif r.table_name = 'term_officers' and r.column_name = 'user_id' then
      update public.term_officers f
      set user_id = p_to
      where f.user_id = p_from
        and not exists (
          select 1 from public.term_officers t
          where t.term_id = f.term_id and t.user_id = p_to
        );
      delete from public.term_officers where user_id = p_from;
    elsif r.table_name = 'member_private' and r.column_name = 'user_id' then
      update public.member_private f
      set user_id = p_to
      where f.user_id = p_from
        and not exists (
          select 1 from public.member_private t
          where t.club_id = f.club_id and t.user_id = p_to
        );
      delete from public.member_private where user_id = p_from;
    elsif r.table_name = 'event_facilitators' and r.column_name = 'user_id' then
      update public.event_facilitators f
      set user_id = p_to
      where f.user_id = p_from
        and not exists (
          select 1 from public.event_facilitators t
          where t.event_id = f.event_id and t.user_id = p_to
        );
      delete from public.event_facilitators where user_id = p_from;
    elsif r.table_name = 'event_rsvps' and r.column_name = 'user_id' then
      update public.event_rsvps f
      set user_id = p_to
      where f.user_id = p_from
        and not exists (
          select 1 from public.event_rsvps t
          where t.event_id = f.event_id and t.user_id = p_to
        );
      delete from public.event_rsvps where user_id = p_from;
    elsif r.table_name = 'attendance' and r.column_name = 'user_id' then
      update public.attendance f
      set user_id = p_to
      where f.user_id = p_from
        and not exists (
          select 1 from public.attendance t
          where t.event_id = f.event_id and t.user_id = p_to
        );
      delete from public.attendance where user_id = p_from;
    elsif r.table_name = 'no_shows' and r.column_name = 'user_id' then
      update public.no_shows f
      set user_id = p_to
      where f.user_id = p_from
        and not exists (
          select 1 from public.no_shows t
          where t.event_id = f.event_id and t.user_id = p_to
        );
      delete from public.no_shows where user_id = p_from;
    elsif r.table_name = 'notice_reads' and r.column_name = 'user_id' then
      update public.notice_reads f
      set user_id = p_to
      where f.user_id = p_from
        and not exists (
          select 1 from public.notice_reads t
          where t.notice_id = f.notice_id and t.user_id = p_to
        );
      delete from public.notice_reads where user_id = p_from;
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

revoke execute on function public.expand_weekly_rrule(timestamptz, text, int) from public, anon, authenticated;
revoke execute on function public.merge_member_reference_targets() from public, anon, authenticated;
revoke execute on function public.merge_member_references(uuid, uuid) from public, anon, authenticated;
grant execute on function public.merge_member_references(uuid, uuid) to service_role;
grant execute on function public.upsert_event(jsonb) to authenticated;

-- T-020b: 자주 쓰는 장소·기본 장소 (FR-A30, SCR-438·403, 04_DATA_MODEL §3-1, 05_API upsert_place·archive_place·set_default_place)
-- club_places: 회원 읽기(RLS), 쓰기는 RPC만. 일정은 장소를 복사해 저장하고 place_id로 어떤 저장 장소였는지만 기억한다.
-- events.overridden: '이 일정만' 바꾼 항목(place 등). 장소 정보를 미래 일정에 적용할 때 따로 바꾼 일정은 제외한다.

create table public.club_places (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  map_url text check (map_url ~* '^https?://'),
  note text check (char_length(note) <= 200),
  course_labels text[] check (
    course_labels is null
    or (
      cardinality(course_labels) = 2
      and char_length(course_labels[1]) between 1 and 20
      and char_length(course_labels[2]) between 1 and 20
    )
  ),
  lat numeric,
  lng numeric,
  is_default boolean not null default false,
  sort int not null default 0,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index club_places_club_idx on public.club_places (club_id, sort);
create unique index club_places_one_default
  on public.club_places (club_id)
  where is_default and archived_at is null;

create trigger club_places_set_updated_at
before update on public.club_places
for each row execute function public.set_updated_at();

alter table public.club_places enable row level security;

create policy club_places_select on public.club_places
for select to authenticated
using (public.is_club_member(club_id));

revoke all on table public.club_places from public, anon, authenticated;
grant select on table public.club_places to authenticated;

alter table public.clubs
  add column home_place_id uuid references public.club_places on delete set null;
comment on column public.clubs.home_place_id is '활동 장소 = 기본 장소 (FR-A30). set_default_place·archive_place만 바꾼다';

alter table public.events
  add column place_id uuid references public.club_places on delete set null,
  add column overridden text[] not null default '{}';
comment on column public.events.place_id is '고른 저장 장소(직접 쓴 장소면 null). 장소 이름·링크는 place_name·place_url에 복사';
comment on column public.events.overridden is '이 일정만 따로 바꾼 항목 이름 (place 등, FR-A30·A32)';

create index events_place_future_idx on public.events (place_id, starts_at) where place_id is not null;

-- 장소 정보를 그 장소를 쓰는 미래 일정(따로 장소를 바꾸지 않은 일정)에 복사한다
create or replace function public._apply_place_to_future(p_from uuid, p_to uuid)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_place public.club_places;
  v_n int;
begin
  select * into v_place from public.club_places where id = p_to;
  update public.events e
  set place_id = v_place.id,
      place_name = v_place.name,
      place_url = v_place.map_url,
      updated_at = now()
  where e.place_id = p_from
    and e.club_id = v_place.club_id
    and e.starts_at > now()
    and not ('place' = any (e.overridden));
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

revoke all on function public._apply_place_to_future(uuid, uuid) from public, anon, authenticated;

create or replace function public.upsert_place(p_place jsonb, p_apply_to_future boolean default false)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid := nullif(p_place->>'id', '')::uuid;
  v_club uuid := nullif(p_place->>'club_id', '')::uuid;
  v_name text := nullif(trim(p_place->>'name'), '');
  v_url text := nullif(trim(p_place->>'map_url'), '');
  v_note text := nullif(trim(p_place->>'note'), '');
  v_labels text[];
  v_existing public.club_places;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;

  if v_id is not null then
    select * into v_existing from public.club_places where id = v_id;
    if not found then
      raise exception 'NOT_FOUND' using errcode = 'P0001';
    end if;
    v_club := v_existing.club_id;
  end if;
  if v_club is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(v_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_existing.archived_at is not null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  if jsonb_typeof(p_place->'course_labels') = 'array' then
    select array_agg(nullif(trim(x), '')) into v_labels
    from jsonb_array_elements_text(p_place->'course_labels') as x;
    if v_labels = array[null, null]::text[] then
      v_labels := null;
    end if;
  end if;

  if v_name is null or char_length(v_name) > 60
     or (v_url is not null and v_url !~* '^https?://')
     or (v_note is not null and char_length(v_note) > 200)
     or (v_labels is not null and (
       cardinality(v_labels) <> 2
       or v_labels[1] is null or v_labels[2] is null
       or char_length(v_labels[1]) > 20 or char_length(v_labels[2]) > 20
     )) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  if v_id is null then
    perform 1 from public.clubs where id = v_club for update;
    if (select count(*) from public.club_places where club_id = v_club and archived_at is null) >= 20 then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    insert into public.club_places (club_id, name, map_url, note, course_labels, sort, is_default)
    values (
      v_club, v_name, v_url, v_note, v_labels,
      coalesce((select max(sort) + 1 from public.club_places where club_id = v_club), 0),
      not exists (
        select 1 from public.club_places
        where club_id = v_club and is_default and archived_at is null
      )
    )
    returning id into v_id;
    update public.clubs set home_place_id = v_id
    where id = v_club and home_place_id is null
      and exists (select 1 from public.club_places where id = v_id and is_default);
    return v_id;
  end if;

  update public.club_places
  set name = v_name, map_url = v_url, note = v_note, course_labels = v_labels
  where id = v_id;

  if coalesce(p_apply_to_future, false) then
    perform public._apply_place_to_future(v_id, v_id);
  end if;
  return v_id;
end;
$$;

revoke all on function public.upsert_place(jsonb, boolean) from public, anon, authenticated;
grant execute on function public.upsert_place(jsonb, boolean) to authenticated;

-- 기본 장소를 바꾸면 clubs.home_place_id도 같이 바꾼다. p_apply_to_future면 이전 기본 장소를 쓰던 미래 일정도 새 장소로
create or replace function public.set_default_place(p_place_id uuid, p_apply_to_future boolean default false)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_place public.club_places;
  v_old uuid;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  select * into v_place from public.club_places where id = p_place_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(v_place.club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_place.archived_at is not null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select id into v_old from public.club_places
  where club_id = v_place.club_id and is_default and archived_at is null
  for update;
  if v_old = p_place_id then
    return;
  end if;

  update public.club_places set is_default = false where id = v_old;
  update public.club_places set is_default = true where id = p_place_id;
  update public.clubs set home_place_id = p_place_id where id = v_place.club_id;

  if coalesce(p_apply_to_future, false) and v_old is not null then
    perform public._apply_place_to_future(v_old, p_place_id);
  end if;
end;
$$;

revoke all on function public.set_default_place(uuid, boolean) from public, anon, authenticated;
grant execute on function public.set_default_place(uuid, boolean) to authenticated;

-- 삭제 대신 보관(FR-A25). 지난 일정은 복사해 둔 장소 이름을 계속 보여 준다
create or replace function public.archive_place(p_place_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_place public.club_places;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  select * into v_place from public.club_places where id = p_place_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(v_place.club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_place.archived_at is not null then
    return;
  end if;
  update public.club_places set archived_at = now(), is_default = false where id = p_place_id;
  update public.clubs set home_place_id = null
  where id = v_place.club_id and home_place_id = p_place_id;
end;
$$;

revoke all on function public.archive_place(uuid) from public, anon, authenticated;
grant execute on function public.archive_place(uuid) to authenticated;

-- upsert_event (0054)에 place_id 추가: 저장 장소를 고르면 이름·링크를 서버에서 복사한다.
-- 수정에서 장소가 바뀌면 overridden에 'place'를 남긴다(장소 정보 미래 적용에서 제외).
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
  v_place_id uuid := nullif(p_event->>'place_id', '')::uuid;
  v_place text := nullif(trim(p_event->>'place_name'), '');
  v_place_url text := nullif(trim(p_event->>'place_url'), '');
  v_capacity int := nullif(p_event->>'capacity', '')::int;
  v_deadline timestamptz := nullif(p_event->>'rsvp_deadline', '')::timestamptz;
  v_recurrence text := nullif(p_event->>'recurrence', '');
  v_round_kind text := nullif(p_event->>'round_kind', '');
  v_course text := nullif(trim(p_event->>'course_name'), '');
  v_tee timestamptz := nullif(p_event->>'tee_time', '')::timestamptz;
  v_set_facilitators boolean := p_event ? 'facilitator_ids';
  v_facilitators uuid[] := '{}';
  v_sport public.sport_code;
  v_series uuid;
  v_starts_list timestamptz[];
  v_s timestamptz;
  v_first uuid;
  v_ids uuid[] := '{}';
  v_dur interval;
  v_saved public.club_places;
  v_old public.events;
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
    select * into v_old from public.events where id = v_id and club_id = v_club;
    if not found then
      raise exception 'NOT_FOUND' using errcode = 'P0001';
    end if;
  end if;

  if v_place_id is not null then
    select * into v_saved from public.club_places where id = v_place_id and club_id = v_club;
    if not found
       or (v_saved.archived_at is not null and v_place_id is distinct from v_old.place_id) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    v_place := v_saved.name;
    v_place_url := v_saved.map_url;
  end if;

  if (v_ends is not null and v_ends <= v_starts)
     or (v_deadline is not null and v_deadline > v_starts)
     or (v_capacity is not null and v_capacity < 1)
     or (v_place_url is not null and v_place_url !~* '^https?://') then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select c.sport into v_sport from public.clubs c where c.id = v_club;
  if v_sport = 'golf' then
    if v_round_kind is not null and v_round_kind not in ('screen', 'field') then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    if v_course is not null and char_length(v_course) > 80 then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  else
    v_round_kind := null;
    v_course := null;
    v_tee := null;
  end if;

  if v_set_facilitators then
    if jsonb_typeof(p_event->'facilitator_ids') <> 'array' then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    select coalesce(array_agg(distinct x::uuid), '{}')
    into v_facilitators
    from jsonb_array_elements_text(p_event->'facilitator_ids') as x;
    if exists (
      select 1 from unnest(v_facilitators) f(user_id)
      where not exists (
        select 1 from public.club_members m
        where m.club_id = v_club and m.user_id = f.user_id and m.status = 'active'
      )
    ) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end if;

  if v_id is not null then
    update public.events
    set title = v_title,
        starts_at = v_starts,
        ends_at = v_ends,
        kind = v_kind,
        place_id = v_place_id,
        place_name = v_place,
        place_url = v_place_url,
        overridden = case
          when (v_old.place_id is distinct from v_place_id
                or v_old.place_name is distinct from v_place
                or v_old.place_url is distinct from v_place_url)
               and not ('place' = any (v_old.overridden))
            then v_old.overridden || 'place'::text
          else v_old.overridden
        end,
        capacity = v_capacity,
        rsvp_deadline = v_deadline,
        round_kind = v_round_kind,
        course_name = v_course,
        tee_time = v_tee,
        updated_at = now()
    where id = v_id;
    if v_set_facilitators then
      delete from public.event_facilitators where event_id = v_id;
      insert into public.event_facilitators (event_id, user_id)
      select v_id, f from unnest(v_facilitators) f;
    end if;
    return v_id;
  end if;

  v_dur := case when v_ends is not null then v_ends - v_starts else null end;
  v_starts_list := public.expand_weekly_rrule(v_starts, v_recurrence, 12);
  v_series := case when cardinality(v_starts_list) > 1 then gen_random_uuid() else null end;

  foreach v_s in array v_starts_list loop
    insert into public.events (
      club_id, kind, title, starts_at, ends_at, place_id, place_name, place_url,
      capacity, rsvp_deadline, recurrence, series_id, qr_secret, created_by,
      round_kind, course_name, tee_time
    ) values (
      v_club, v_kind, v_title, v_s,
      case when v_dur is null then null else v_s + v_dur end,
      v_place_id, v_place, v_place_url, v_capacity,
      case
        when v_deadline is null then null
        else v_s - (v_starts - v_deadline)
      end,
      v_recurrence, v_series,
      encode(extensions.gen_random_bytes(16), 'hex'),
      v_uid,
      v_round_kind, v_course,
      case when v_tee is null then null else v_s + (v_tee - v_starts) end
    )
    returning id into v_id;
    v_ids := v_ids || v_id;
    if v_first is null then
      v_first := v_id;
    end if;
  end loop;

  if cardinality(v_facilitators) > 0 then
    insert into public.event_facilitators (event_id, user_id)
    select e, f from unnest(v_ids) e cross join unnest(v_facilitators) f;
  end if;

  perform public.enqueue_club_notification(
    v_club,
    'event.created',
    'push.event.created.title',
    'push.event.created.body',
    jsonb_build_object('event_id', v_first, 'title', v_title),
    '/event/' || v_first::text,
    'event.created:' || coalesce(v_series, v_first)::text
  );

  return v_first;
end;
$$;

grant execute on function public.upsert_event(jsonb) to authenticated;

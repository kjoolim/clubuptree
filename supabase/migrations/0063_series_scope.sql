-- T-020d: 반복 일정 수정·취소 범위 (FR-A32, SCR-403a·439, 04_DATA_MODEL §3-1, 05_API update_series·cancel_event)
-- · events.cancelled_at·cancel_reason: 취소는 삭제가 아니라 표시. 취소된 일정에는 참석 응답 불가(EVENT_CANCELLED).
-- · 기록 보호: 출석·경기(골프 스코어 포함)·시상이 있는 일정과 지난 일정은 어떤 범위로도 바뀌지 않는다(FR-A25).
-- · update_series: this / following / all. '이후'·'모든'은 따로 고친 일정(overridden)을 그대로 두고,
--   덮어쓰기를 고르면 그 일정에도 바뀐 항목만 덮어쓴다.
--   규칙(rrule)이 바뀌면 그 회차에서 시리즈를 나눈다: 응답 없는 이후 일정은 지우고 새 규칙으로 다시 만들고,
--   응답 있는 일정은 취소 표시 + 알림.
-- · 알림은 범위 전체를 한 번으로(응답자마다 1건, 묶음 키 series + 트랜잭션).

alter table public.events
  add column cancelled_at timestamptz,
  add column cancel_reason text check (char_length(cancel_reason) <= 200);

comment on column public.events.cancelled_at is '취소 표시 (FR-A32). 목록에는 취소됨으로 남는다';

-- ── 기록·응답 판정 ─────────────────────────────────────────────
create or replace function public._event_has_records(p_event_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.attendance a where a.event_id = p_event_id)
      or exists (select 1 from public.matches m where m.event_id = p_event_id)
      or exists (
        select 1 from public.award_grants g
        where g.event_id = p_event_id and g.status = 'granted'
      );
$$;

-- 지난 일정·취소된 일정·기록 있는 일정은 시리즈 수정·취소 대상이 아니다
create or replace function public._event_locked(p_event_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select e.starts_at <= now()
      or e.cancelled_at is not null
      or public._event_has_records(e.id)
  from public.events e
  where e.id = p_event_id;
$$;

create or replace function public._event_has_rsvps(p_event_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.event_rsvps r where r.event_id = p_event_id)
      or exists (select 1 from public.event_guest_rsvps g where g.event_id = p_event_id);
$$;

-- 범위 전체의 응답자에게 한 번씩 (참석·대기·미정)
create or replace function public._notify_event_responders(
  p_event_ids uuid[],
  p_club uuid,
  p_key text,
  p_params jsonb,
  p_deeplink text,
  p_group text
)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid;
  v_count int := 0;
begin
  for v_uid in
    select distinct r.user_id
    from public.event_rsvps r
    where r.event_id = any (p_event_ids)
      and r.status in ('going', 'waitlist', 'maybe')
  loop
    if public.enqueue_notification(
      v_uid, p_club, p_key,
      'push.' || p_key || '.title',
      'push.' || p_key || '.body',
      p_params, p_deeplink, p_group || ':' || v_uid::text, now()
    ) is not null then
      v_count := v_count + 1;
    end if;
  end loop;
  return v_count;
end;
$$;

-- ── 한 회차에 patch 적용 ───────────────────────────────────────
-- 항목 묶음: title / place(place_id·place_name·place_url) / time(date·time·duration_min) /
-- capacity / deadline(rsvp_deadline_offset_min) / round(round_kind·course_name) / tee(tee_offset_min) /
-- facilitators(facilitator_ids)
-- p_force: 따로 고친 일정에도 바뀐 항목을 덮어쓴다. p_mark: '이 일정만' → overridden에 남긴다.
create or replace function public._event_apply_patch(
  p_event_id uuid,
  p jsonb,
  p_force boolean,
  p_mark boolean
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  e public.events;
  v_tz text;
  v_groups text[] := '{}';
  v_apply text[] := '{}';
  g text;
  v_local timestamp;
  v_start timestamptz;
  v_end timestamptz;
  v_deadline timestamptz;
  v_tee timestamptz;
  v_place public.club_places;
  v_place_id uuid;
  v_place_name text;
  v_place_url text;
  v_over text[];
begin
  select * into e from public.events where id = p_event_id for update;
  v_tz := public._club_timezone(e.club_id);

  if p ? 'title' then v_groups := v_groups || 'title'::text; end if;
  if p ? 'place_id' or p ? 'place_name' or p ? 'place_url' then v_groups := v_groups || 'place'::text; end if;
  if p ? 'date' or p ? 'time' or p ? 'duration_min' then v_groups := v_groups || 'time'::text; end if;
  if p ? 'capacity' then v_groups := v_groups || 'capacity'::text; end if;
  if p ? 'rsvp_deadline_offset_min' then v_groups := v_groups || 'deadline'::text; end if;
  if p ? 'round_kind' or p ? 'course_name' then v_groups := v_groups || 'round'::text; end if;
  if p ? 'tee_offset_min' then v_groups := v_groups || 'tee'::text; end if;
  if p ? 'facilitator_ids' then v_groups := v_groups || 'facilitators'::text; end if;

  -- '이후'·'모든': 따로 고친 일정은 통째로 그대로 둔다 (TC-DB-SER-05, 목업 EventScope)
  if not p_force and not p_mark and cardinality(e.overridden) > 0 then
    return false;
  end if;
  v_apply := v_groups;
  if cardinality(v_apply) = 0 then
    return false;
  end if;

  v_start := e.starts_at;
  v_end := e.ends_at;
  v_deadline := e.rsvp_deadline;
  v_tee := e.tee_time;
  if 'time' = any (v_apply) then
    v_local := e.starts_at at time zone v_tz;
    v_start := (
      coalesce(nullif(p ->> 'date', '')::date, v_local::date)
      + coalesce(nullif(p ->> 'time', '')::time, v_local::time)
    ) at time zone v_tz;
    if p ? 'duration_min' then
      v_end := case when nullif(p ->> 'duration_min', '') is null then null
                    else v_start + make_interval(mins => (p ->> 'duration_min')::int) end;
    else
      v_end := case when e.ends_at is null then null else v_start + (e.ends_at - e.starts_at) end;
    end if;
    v_deadline := case when e.rsvp_deadline is null then null
                       else v_start - (e.starts_at - e.rsvp_deadline) end;
    v_tee := case when e.tee_time is null then null else v_start + (e.tee_time - e.starts_at) end;
  end if;
  if 'deadline' = any (v_apply) then
    v_deadline := case when nullif(p ->> 'rsvp_deadline_offset_min', '') is null then null
                       else v_start - make_interval(mins => (p ->> 'rsvp_deadline_offset_min')::int) end;
  end if;
  if 'tee' = any (v_apply) then
    v_tee := case when nullif(p ->> 'tee_offset_min', '') is null then null
                  else v_start + make_interval(mins => (p ->> 'tee_offset_min')::int) end;
  end if;

  v_place_id := e.place_id;
  v_place_name := e.place_name;
  v_place_url := e.place_url;
  if 'place' = any (v_apply) then
    v_place_id := nullif(p ->> 'place_id', '')::uuid;
    if v_place_id is not null then
      select * into v_place from public.club_places where id = v_place_id;
      v_place_name := v_place.name;
      v_place_url := v_place.map_url;
    else
      v_place_name := nullif(trim(p ->> 'place_name'), '');
      v_place_url := nullif(trim(p ->> 'place_url'), '');
    end if;
  end if;

  v_over := e.overridden;
  foreach g in array v_apply loop
    if p_mark and not (g = any (v_over)) then
      v_over := v_over || g;
    elsif p_force and not p_mark then
      v_over := array_remove(v_over, g);
    end if;
  end loop;

  update public.events
  set title = case when 'title' = any (v_apply) then trim(p ->> 'title') else title end,
      starts_at = v_start,
      ends_at = v_end,
      rsvp_deadline = v_deadline,
      tee_time = v_tee,
      place_id = v_place_id,
      place_name = v_place_name,
      place_url = v_place_url,
      capacity = case when 'capacity' = any (v_apply) then nullif(p ->> 'capacity', '')::int else capacity end,
      round_kind = case when 'round' = any (v_apply) and p ? 'round_kind'
                        then nullif(p ->> 'round_kind', '') else round_kind end,
      course_name = case when 'round' = any (v_apply) and p ? 'course_name'
                         then nullif(trim(p ->> 'course_name'), '') else course_name end,
      overridden = v_over
  where id = e.id;

  if 'facilitators' = any (v_apply) then
    delete from public.event_facilitators where event_id = e.id;
    insert into public.event_facilitators (event_id, user_id)
    select e.id, f::uuid
    from jsonb_array_elements_text(p -> 'facilitator_ids') f
    where exists (
      select 1 from public.club_members m
      where m.club_id = e.club_id and m.user_id = f::uuid and m.status = 'active'
    )
    on conflict do nothing;
  end if;
  return true;
end;
$$;

-- 시리즈 template에 patch 반영 (앞으로 만들 회차가 쓰는 값)
create or replace function public._series_template_merge(t jsonb, p jsonb, v_place public.club_places)
returns jsonb
language plpgsql
immutable
as $$
begin
  if p ? 'title' then t := t || jsonb_build_object('title', trim(p ->> 'title')); end if;
  if p ? 'place_id' or p ? 'place_name' or p ? 'place_url' then
    t := t || jsonb_build_object(
      'place_id', nullif(p ->> 'place_id', ''),
      'place_name', case when v_place.id is not null then v_place.name else nullif(trim(p ->> 'place_name'), '') end,
      'place_url', case when v_place.id is not null then v_place.map_url else nullif(trim(p ->> 'place_url'), '') end
    );
  end if;
  if p ? 'duration_min' then t := t || jsonb_build_object('duration_min', p -> 'duration_min'); end if;
  if p ? 'capacity' then t := t || jsonb_build_object('capacity', p -> 'capacity'); end if;
  if p ? 'rsvp_deadline_offset_min' then
    t := t || jsonb_build_object('rsvp_deadline_offset_min', p -> 'rsvp_deadline_offset_min');
  end if;
  if p ? 'round_kind' then t := t || jsonb_build_object('round_kind', p -> 'round_kind'); end if;
  if p ? 'course_name' then t := t || jsonb_build_object('course_name', p -> 'course_name'); end if;
  if p ? 'tee_offset_min' then t := t || jsonb_build_object('tee_offset_min', p -> 'tee_offset_min'); end if;
  if p ? 'facilitator_ids' then t := t || jsonb_build_object('facilitator_ids', p -> 'facilitator_ids'); end if;
  return t;
end;
$$;

-- ── update_series ─────────────────────────────────────────────
create or replace function public.update_series(
  p_event_id uuid,
  p_scope text,
  p_patch jsonb,
  p_overwrite_overridden boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  e public.events;
  s public.event_series;
  v_club public.clubs;
  p jsonb := coalesce(p_patch, '{}'::jsonb);
  v_tz text;
  v_rrule text;
  v_rule_change boolean := false;
  v_place public.club_places;
  v_targets uuid[];
  v_id uuid;
  v_touched uuid[] := '{}';
  v_updated int := 0;
  v_recreated int := 0;
  v_cancelled int := 0;
  v_skipped int := 0;
  v_pivot public.events;
  v_before int;
  v_new uuid;
  v_new_ids uuid[];
  v_template jsonb;
  v_dtstart timestamp;
  v_horizon date;
  v_link uuid;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if p_scope is null or p_scope not in ('this', 'following', 'all') or jsonb_typeof(p) <> 'object' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  select * into e from public.events where id = p_event_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(e.club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if e.series_id is null and p_scope <> 'this' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  select * into v_club from public.clubs where id = e.club_id;
  v_tz := public._club_timezone(e.club_id);

  -- 값 검사 (create_series와 같은 범위)
  if (p ? 'title' and (nullif(trim(p ->> 'title'), '') is null or char_length(trim(p ->> 'title')) > 80))
     or (p ? 'date' and (p_scope <> 'this' or nullif(p ->> 'date', '') is null))
     or (p ? 'time' and nullif(p ->> 'time', '') is null)
     or (nullif(p ->> 'duration_min', '') is not null and (p ->> 'duration_min')::int not between 1 and 1440)
     or (nullif(p ->> 'capacity', '') is not null and (p ->> 'capacity')::int < 1)
     or (nullif(p ->> 'rsvp_deadline_offset_min', '') is not null
         and (p ->> 'rsvp_deadline_offset_min')::int not between 0 and 43200)
     or (nullif(p ->> 'tee_offset_min', '') is not null and (p ->> 'tee_offset_min')::int not between -720 and 720)
     or (nullif(trim(p ->> 'place_url'), '') is not null and trim(p ->> 'place_url') !~* '^https?://')
     or (nullif(trim(p ->> 'place_name'), '') is not null and char_length(trim(p ->> 'place_name')) > 60) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if (p ? 'round_kind' or p ? 'course_name' or p ? 'tee_offset_min') and v_club.sport <> 'golf' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if nullif(p ->> 'round_kind', '') is not null and p ->> 'round_kind' not in ('screen', 'field') then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if p ? 'facilitator_ids' and (
       jsonb_typeof(p -> 'facilitator_ids') <> 'array'
       or exists (
         select 1 from jsonb_array_elements_text(p -> 'facilitator_ids') f
         where not exists (
           select 1 from public.club_members m
           where m.club_id = e.club_id and m.user_id = f::uuid and m.status = 'active'
         )
       )) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if nullif(p ->> 'place_id', '') is not null then
    select * into v_place from public.club_places
    where id = (p ->> 'place_id')::uuid and club_id = e.club_id;
    if not found or v_place.archived_at is not null then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end if;

  if e.series_id is not null then
    select * into s from public.event_series where id = e.series_id for update;
  end if;
  if p ? 'rrule' then
    v_rrule := upper(trim(coalesce(p ->> 'rrule', '')));
    if p_scope = 'this' or v_rrule = '' then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    -- 지원 밖 규칙은 VALIDATION_FAILED
    perform public._series_occurrences(v_rrule, s.dtstart_local, null, 1, null, 1);
    v_rule_change := v_rrule <> s.rrule;
  end if;

  -- ── 이 일정만 ──
  if p_scope = 'this' then
    if public._event_locked(e.id) then
      v_skipped := 1;
    elsif public._event_apply_patch(e.id, p - 'rrule', true, e.series_id is not null) then
      v_updated := 1;
      v_touched := array[e.id];
    end if;
  elsif not v_rule_change then
    -- ── 이후 / 모든 (규칙 그대로) ──
    select coalesce(array_agg(x.id order by x.series_index), '{}') into v_targets
    from public.events x
    where x.series_id = s.id
      and x.cancelled_at is null
      and x.starts_at > now()
      and (p_scope = 'all' or x.series_index >= e.series_index);
    foreach v_id in array v_targets loop
      if public._event_has_records(v_id) then
        v_skipped := v_skipped + 1;
      elsif public._event_apply_patch(v_id, p - 'rrule', p_overwrite_overridden, false) then
        v_updated := v_updated + 1;
        v_touched := v_touched || v_id;
      end if;
    end loop;
    -- 앞으로 만들 회차도 같은 값으로
    v_template := public._series_template_merge(s.template, p, v_place);
    update public.event_series
    set template = v_template,
        dtstart_local = case when nullif(p ->> 'time', '') is null then dtstart_local
                             else dtstart_local::date + (p ->> 'time')::time end
    where id = s.id;
  else
    -- ── 규칙 변경: 그 회차에서 시리즈를 나눈다 ──
    if p_scope = 'following' then
      v_pivot := e;
    else
      select * into v_pivot from public.events x
      where x.series_id = s.id and x.cancelled_at is null and x.starts_at > now()
      order by x.series_index limit 1;
    end if;
    if v_pivot.id is null or v_pivot.starts_at <= now() then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;

    update public.event_series set ended_at = now() where id = s.id;

    for v_id in
      select x.id from public.events x
      where x.series_id = s.id and x.cancelled_at is null and x.starts_at > now()
        and x.series_index >= v_pivot.series_index
      order by x.series_index
    loop
      if public._event_has_records(v_id) then
        v_skipped := v_skipped + 1;
      elsif public._event_has_rsvps(v_id) then
        update public.events set cancelled_at = now() where id = v_id;
        v_cancelled := v_cancelled + 1;
        v_touched := v_touched || v_id;
      else
        delete from public.events where id = v_id;
      end if;
    end loop;

    select count(*)::int into v_before
    from public.events x where x.series_id = s.id and x.series_index < v_pivot.series_index;

    v_template := public._series_template_merge(s.template, p, v_place);

    v_dtstart := (v_pivot.starts_at at time zone v_tz)::date
      + coalesce(nullif(p ->> 'time', '')::time, s.dtstart_local::time);
    if s.until_date is null and s.max_count is null then
      v_horizon := public._series_continuous_horizon(v_rrule, v_dtstart::date);
    end if;

    insert into public.event_series (
      club_id, rrule, dtstart_local, tz, until_date, max_count, template, generated_until,
      split_from, season_label, created_by
    ) values (
      s.club_id, v_rrule, v_dtstart, s.tz, s.until_date,
      case when s.max_count is null then null else greatest(1, s.max_count - v_before) end,
      v_template, v_dtstart::date, s.id, s.season_label, v_uid
    )
    returning id into v_new;
    v_new_ids := public._series_generate(v_new, v_horizon);
    v_recreated := cardinality(v_new_ids);
    v_touched := v_touched || v_new_ids;
  end if;

  if cardinality(v_touched) > 0 then
    v_link := coalesce(v_new_ids[1], e.id);
    perform public._notify_event_responders(
      v_touched,
      e.club_id,
      'event.updated',
      jsonb_build_object('event_id', v_link, 'title', coalesce(nullif(trim(p ->> 'title'), ''), e.title)),
      '/event/' || v_link::text,
      'event.updated:' || coalesce(e.series_id, e.id)::text || ':' || txid_current()::text
    );
  end if;

  return jsonb_build_object(
    'updated', v_updated,
    'recreated', v_recreated,
    'cancelled', v_cancelled,
    'skipped_with_records', v_skipped,
    'series_id', coalesce(v_new, e.series_id)
  );
end;
$$;

-- ── cancel_event ──────────────────────────────────────────────
create or replace function public.cancel_event(
  p_event_id uuid,
  p_scope text default 'this',
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  e public.events;
  v_reason text := nullif(trim(p_reason), '');
  v_id uuid;
  v_ids uuid[] := '{}';
  v_skipped int := 0;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if p_scope is null or p_scope not in ('this', 'following')
     or (v_reason is not null and char_length(v_reason) > 200) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  select * into e from public.events where id = p_event_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(e.club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if e.series_id is null and p_scope <> 'this' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  for v_id in
    select x.id from public.events x
    where (p_scope = 'this' and x.id = e.id)
       or (p_scope = 'following' and x.series_id = e.series_id
           and x.series_index >= e.series_index and x.cancelled_at is null and x.starts_at > now())
    order by x.series_index
  loop
    if public._event_locked(v_id) then
      v_skipped := v_skipped + 1;
    else
      update public.events set cancelled_at = now(), cancel_reason = v_reason where id = v_id;
      v_ids := v_ids || v_id;
    end if;
  end loop;

  if p_scope = 'following' then
    update public.event_series set ended_at = coalesce(ended_at, now()) where id = e.series_id;
  end if;

  if cardinality(v_ids) > 0 then
    perform public._notify_event_responders(
      v_ids,
      e.club_id,
      'event.cancelled',
      jsonb_build_object('event_id', v_ids[1], 'title', e.title, 'count', cardinality(v_ids)),
      '/event/' || v_ids[1]::text,
      'event.cancelled:' || coalesce(e.series_id, e.id)::text || ':' || txid_current()::text
    );
  end if;

  return jsonb_build_object('cancelled', cardinality(v_ids), 'skipped_with_records', v_skipped);
end;
$$;

-- ── rsvp: 취소된 일정은 응답 불가 (0028 정의 + EVENT_CANCELLED) ──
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
      return jsonb_build_object('status', 'going', 'waitlist_pos', null);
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

  return jsonb_build_object('status', v_status, 'waitlist_pos', v_pos);
end;
$$;

-- ── 일정 상세에 취소·시리즈 정보 (0057 정의 + cancelled_at·cancel_reason·series_id) ──
create or replace function public.get_event_detail(p_event_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_club uuid;
  v_uid uuid := auth.uid();
begin
  select club_id into v_club from public.events where id = p_event_id;
  if v_club is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_member(v_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  return (
    select jsonb_build_object(
      'event', jsonb_build_object(
        'id', e.id,
        'club_id', e.club_id,
        'title', e.title,
        'starts_at', e.starts_at,
        'ends_at', e.ends_at,
        'place_name', e.place_name,
        'place_url', e.place_url,
        'capacity', e.capacity,
        'rsvp_deadline', e.rsvp_deadline,
        'kind', e.kind,
        'handicap_policy_id', e.handicap_policy_id,
        'series_id', e.series_id,
        'cancelled_at', e.cancelled_at,
        'cancel_reason', e.cancel_reason
      ),
      'my_rsvp', (
        select jsonb_build_object('status', r.status, 'waitlist_pos', r.waitlist_pos)
        from event_rsvps r where r.event_id = e.id and r.user_id = v_uid
      ),
      'going', coalesce((
        select jsonb_agg(jsonb_build_object(
          'user_id', r.user_id,
          'name', coalesce(nullif(cm.display_name, ''), p.nickname)
        ) order by r.responded_at)
        from event_rsvps r
        join profiles p on p.id = r.user_id
        left join club_members cm on cm.club_id = e.club_id and cm.user_id = r.user_id
        where r.event_id = e.id and r.status = 'going'
      ), '[]'::jsonb),
      'going_count', (select count(*)::int from event_rsvps r where r.event_id = e.id and r.status = 'going'),
      'waitlist_count', (select count(*)::int from event_rsvps r where r.event_id = e.id and r.status = 'waitlist'),
      'maybe_count', (select count(*)::int from event_rsvps r where r.event_id = e.id and r.status = 'maybe'),
      'not_going_count', (select count(*)::int from event_rsvps r where r.event_id = e.id and r.status = 'not_going'),
      'facilitators', coalesce((
        select jsonb_agg(jsonb_build_object(
          'user_id', f.user_id,
          'name', coalesce(nullif(cm.display_name, ''), p.nickname)
        ) order by coalesce(nullif(cm.display_name, ''), p.nickname))
        from event_facilitators f
        join profiles p on p.id = f.user_id
        left join club_members cm on cm.club_id = e.club_id and cm.user_id = f.user_id
        where f.event_id = e.id
      ), '[]'::jsonb),
      'team_sheet_status', (
        select s.status from team_sheets s
        where s.event_id = e.id
        order by s.updated_at desc
        limit 1
      )
    )
    from events e where e.id = p_event_id
  );
end;
$$;

-- ── 일정 목록에 취소 표시 (0022 정의 + cancelled_at) ──
create or replace function public.list_club_events(
  p_club_id uuid,
  p_from timestamptz default null,
  p_to timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_club_member(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  return coalesce((
    select jsonb_agg(row_to_json(x)::jsonb order by x.starts_at)
    from (
      select id, title, starts_at, ends_at, place_name, capacity, rsvp_deadline, kind, cancelled_at,
        (select count(*)::int from event_rsvps r where r.event_id = e.id and r.status = 'going') as going_count
      from public.events e
      where e.club_id = p_club_id
        and (p_from is null or e.starts_at >= p_from)
        and (p_to is null or e.starts_at < p_to)
      order by e.starts_at
      limit 100
    ) x
  ), '[]'::jsonb);
end;
$$;

revoke all on function public._event_has_records(uuid) from public, anon, authenticated;
revoke all on function public._event_locked(uuid) from public, anon, authenticated;
revoke all on function public._event_has_rsvps(uuid) from public, anon, authenticated;
revoke all on function public._notify_event_responders(uuid[], uuid, text, jsonb, text, text) from public, anon, authenticated;
revoke all on function public._event_apply_patch(uuid, jsonb, boolean, boolean) from public, anon, authenticated;
revoke all on function public._series_template_merge(jsonb, jsonb, public.club_places) from public, anon, authenticated;
revoke all on function public.update_series(uuid, text, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.update_series(uuid, text, jsonb, boolean) to authenticated;
revoke all on function public.cancel_event(uuid, text, text) from public, anon, authenticated;
grant execute on function public.cancel_event(uuid, text, text) to authenticated;
revoke all on function public.rsvp(uuid, public.rsvp_status, text) from public, anon;
grant execute on function public.rsvp(uuid, public.rsvp_status, text) to authenticated;
revoke all on function public.get_event_detail(uuid) from public, anon;
grant execute on function public.get_event_detail(uuid) to authenticated;
revoke all on function public.list_club_events(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.list_club_events(uuid, timestamptz, timestamptz) to authenticated;

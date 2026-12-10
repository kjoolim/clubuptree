-- T-020a: 일정 편집 보강 (docs/audits/2026-12-10-conformance-audit.md 2.2·3.3-1, FR-A04, FR-B27, SCR-403)
-- 골프 라운드 정보(스크린/필드·코스·티타임) 열 추가, upsert_event에 진행자 지정·시간 검증 추가.
-- 열 추가만 하므로 events 테이블 grant(0021: authenticated select)는 그대로다. 쓰기는 upsert_event RPC로만.

alter table public.events
  add column round_kind text check (round_kind in ('screen', 'field')),
  add column course_name text check (char_length(course_name) <= 80),
  add column tee_time timestamptz;

comment on column public.events.round_kind is '골프 일정의 스크린/필드 (골프 클럽만)';
comment on column public.events.course_name is '골프 일정의 코스·매장 이름 (골프 클럽만)';
comment on column public.events.tee_time is '골프 일정의 첫 티타임 (골프 클럽만, 모임 시간과 다를 수 있음)';

-- 수정(id 있음)은 그 일정 1건만 바꾼다. 반복 규칙은 생성 때만 정하고 수정에서 건드리지 않는다.
-- facilitator_ids 키가 있을 때만 진행자를 그 목록으로 바꾼다(없으면 기존 유지).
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
        place_name = v_place,
        place_url = v_place_url,
        capacity = v_capacity,
        rsvp_deadline = v_deadline,
        round_kind = v_round_kind,
        course_name = v_course,
        tee_time = v_tee,
        updated_at = now()
    where id = v_id and club_id = v_club;
    if not found then
      raise exception 'NOT_FOUND' using errcode = 'P0001';
    end if;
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
      club_id, kind, title, starts_at, ends_at, place_name, place_url,
      capacity, rsvp_deadline, recurrence, series_id, qr_secret, created_by,
      round_kind, course_name, tee_time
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

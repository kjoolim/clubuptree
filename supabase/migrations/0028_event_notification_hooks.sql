-- T-024 키 연결 보강: event.created · event.waitlist_promoted · event.deadline
-- enqueue_* 는 0025 이후이므로 여기서 upsert_event / rsvp 를 교체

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

-- 마감 2시간 전 미응답자 (pg_cron → service_role)
create or replace function public.enqueue_event_deadline_reminders()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event public.events%rowtype;
  v_member uuid;
  v_count int := 0;
  v_nid uuid;
  v_group text;
begin
  for v_event in
    select *
    from public.events e
    where e.rsvp_deadline is not null
      and e.rsvp_deadline > now()
      and e.rsvp_deadline <= now() + interval '2 hours'
  loop
    v_group := 'event.deadline:' || v_event.id::text;
    for v_member in
      select m.user_id
      from public.club_members m
      where m.club_id = v_event.club_id and m.status = 'active'
        and not exists (
          select 1 from public.event_rsvps r
          where r.event_id = v_event.id and r.user_id = m.user_id
        )
        and not exists (
          select 1 from public.notifications n
          where n.user_id = m.user_id and n.group_key = v_group
        )
    loop
      v_nid := public.enqueue_notification(
        v_member,
        v_event.club_id,
        'event.deadline',
        'push.event.deadline.title',
        'push.event.deadline.body',
        jsonb_build_object('event_id', v_event.id, 'title', v_event.title),
        '/event/' || v_event.id::text,
        v_group,
        now()
      );
      if v_nid is not null then
        v_count := v_count + 1;
      end if;
    end loop;
  end loop;
  return v_count;
end;
$$;

revoke execute on function public.enqueue_event_deadline_reminders() from public, anon, authenticated;
grant execute on function public.enqueue_event_deadline_reminders() to service_role;

grant execute on function public.upsert_event(jsonb) to authenticated;
grant execute on function public.rsvp(uuid, public.rsvp_status, text) to authenticated;

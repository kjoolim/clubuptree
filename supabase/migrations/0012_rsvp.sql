-- T-021: rsvp (정원·대기·자동 승격·마감). 알림 발송은 T-024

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

  -- 참석 → 불참/미정: 대기 1번 승격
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
      -- 대기 번호 재정렬
      update public.event_rsvps e
      set waitlist_pos = s.ord
      from (
        select user_id, row_number() over (order by waitlist_pos nulls last, responded_at) as ord
        from public.event_rsvps
        where event_id = p_event_id and status = 'waitlist'
      ) s
      where e.event_id = p_event_id and e.user_id = s.user_id;
      -- 푸시 자리: event.waitlist_promoted (T-024)
    end if;
  end if;

  return jsonb_build_object('status', v_status, 'waitlist_pos', v_pos);
end;
$$;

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
      select id, title, starts_at, ends_at, place_name, capacity, rsvp_deadline, kind,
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
        'kind', e.kind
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
      'waitlist_count', (select count(*)::int from event_rsvps r where r.event_id = e.id and r.status = 'waitlist')
    )
    from events e where e.id = p_event_id
  );
end;
$$;

grant execute on function public.rsvp(uuid, public.rsvp_status, text) to authenticated;
grant execute on function public.list_club_events(uuid, timestamptz, timestamptz) to authenticated;
grant execute on function public.get_event_detail(uuid) to authenticated;

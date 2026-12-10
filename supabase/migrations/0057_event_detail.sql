-- T-021a: 일정 상세 목업대로 (SCR-102, FR-A05, 감사 2026-12-10 §2.1·3.3-4)
-- get_event_detail에 진행자 이름, 미정·불참 수, 편성 상태를 더한다.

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
        'handicap_policy_id', e.handicap_policy_id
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
      -- 가장 최근 편성의 상태: null(편성 전) / editing / final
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

revoke all on function public.get_event_detail(uuid) from public, anon;
grant execute on function public.get_event_detail(uuid) to authenticated;

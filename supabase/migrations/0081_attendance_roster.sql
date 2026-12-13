-- 출석 명단: 명부 포함 활성 회원 전체 (FR-A21, SCR-404, FLOW-03)
-- 편짜기·조편성 인원은 출석 확정 뒤 attendance 기준 (없으면 going 유지)

-- 운영진 출석 체크 후보: 활성 회원 전체. 참석 응답자 먼저, 나머지는 아래.
create or replace function public.list_attendance_candidates(p_event_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_club uuid;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;

  select club_id into v_club from public.events where id = p_event_id;
  if v_club is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(v_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  return coalesce(
    (
      select jsonb_agg(
        jsonb_build_object(
          'user_id', x.user_id,
          'name', x.name,
          'is_placeholder', x.is_placeholder,
          'rsvp_going', x.rsvp_going,
          'already_attended', x.already_attended
        )
        order by x.sort_key, x.name
      )
      from (
        select
          m.user_id,
          coalesce(nullif(m.display_name, ''), p.nickname) as name,
          p.is_placeholder,
          exists (
            select 1 from public.event_rsvps r
            where r.event_id = p_event_id
              and r.user_id = m.user_id
              and r.status = 'going'
          ) as rsvp_going,
          exists (
            select 1 from public.attendance a
            where a.event_id = p_event_id and a.user_id = m.user_id
          ) as already_attended,
          case
            when exists (
              select 1 from public.event_rsvps r
              where r.event_id = p_event_id
                and r.user_id = m.user_id
                and r.status = 'going'
            ) then 0
            else 1
          end as sort_key
        from public.club_members m
        join public.profiles p on p.id = m.user_id
        where m.club_id = v_club
          and m.status = 'active'
          and p.merged_into is null
          and p.deleted_at is null
      ) x
    ),
    '[]'::jsonb
  );
end;
$$;

-- 편짜기·조편성 대상: 출석이 있으면 출석자, 없으면 참석(going) 응답자
create or replace function public.list_event_players(p_event_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_club uuid;
  v_has_attendance boolean;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;

  select club_id into v_club from public.events where id = p_event_id;
  if v_club is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_member(v_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  select exists (
    select 1 from public.attendance a where a.event_id = p_event_id
  ) into v_has_attendance;

  if v_has_attendance then
    return coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'user_id', x.user_id,
            'name', x.name,
            'is_placeholder', x.is_placeholder
          )
          order by x.name
        )
        from (
          select
            a.user_id,
            coalesce(nullif(cm.display_name, ''), p.nickname) as name,
            p.is_placeholder
          from public.attendance a
          join public.profiles p on p.id = a.user_id
          left join public.club_members cm
            on cm.club_id = v_club and cm.user_id = a.user_id
          where a.event_id = p_event_id
        ) x
      ),
      '[]'::jsonb
    );
  end if;

  return coalesce(
    (
      select jsonb_agg(
        jsonb_build_object(
          'user_id', x.user_id,
          'name', x.name,
          'is_placeholder', x.is_placeholder
        )
        order by x.responded_at, x.name
      )
      from (
        select
          r.user_id,
          coalesce(nullif(cm.display_name, ''), p.nickname) as name,
          p.is_placeholder,
          r.responded_at
        from public.event_rsvps r
        join public.profiles p on p.id = r.user_id
        left join public.club_members cm
          on cm.club_id = v_club and cm.user_id = r.user_id
        where r.event_id = p_event_id
          and r.status = 'going'
      ) x
    ),
    '[]'::jsonb
  );
end;
$$;

-- 조편성 핸디: 출석 확정 후면 출석자 기준 (없으면 going 유지)
create or replace function public.list_group_handicaps(p_event uuid)
returns table (user_id uuid, handicap numeric, source text, provisional boolean)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_club uuid;
  v_metric public.rating_metric;
  v_has_attendance boolean;
begin
  if auth.uid() is null then
    raise exception 'UNAUTHORIZED' using errcode = 'P0001';
  end if;

  select e.club_id,
         case when e.round_kind = 'field' then 'handicap_field' else 'handicap_screen' end::public.rating_metric
    into v_club, v_metric
  from public.events e
  where e.id = p_event;
  if v_club is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.can_make_teams(p_event) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  select exists (
    select 1 from public.attendance a where a.event_id = p_event
  ) into v_has_attendance;

  if v_has_attendance then
    return query
    select a.user_id,
           coalesce(hs.final_value, pr.value),
           case
             when hs.user_id is not null then 'snapshot'
             when pr.user_id is not null then v_metric::text
             else null
           end,
           case
             when hs.user_id is not null then false
             when pr.user_id is not null then pr.provisional
             else true
           end
    from public.attendance a
    left join public.handicap_snapshots hs on hs.event_id = p_event and hs.user_id = a.user_id
    left join public.player_ratings pr
      on pr.club_id = v_club and pr.user_id = a.user_id and pr.metric = v_metric
    where a.event_id = p_event;
    return;
  end if;

  return query
  select r.user_id,
         coalesce(hs.final_value, pr.value),
         case
           when hs.user_id is not null then 'snapshot'
           when pr.user_id is not null then v_metric::text
           else null
         end,
         case
           when hs.user_id is not null then false
           when pr.user_id is not null then pr.provisional
           else true
         end
  from public.event_rsvps r
  left join public.handicap_snapshots hs on hs.event_id = p_event and hs.user_id = r.user_id
  left join public.player_ratings pr
    on pr.club_id = v_club and pr.user_id = r.user_id and pr.metric = v_metric
  where r.event_id = p_event
    and r.status = 'going';
end;
$$;

-- 출석 확정: 활성 클럽 회원만 (명부 포함)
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
  end loop;

  -- 참석(going) 응답인데 출석 목록·기존 attendance에 없으면 노쇼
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

revoke all on function public.list_attendance_candidates(uuid) from public, anon, authenticated;
grant execute on function public.list_attendance_candidates(uuid) to authenticated;

revoke all on function public.list_event_players(uuid) from public, anon, authenticated;
grant execute on function public.list_event_players(uuid) to authenticated;

revoke all on function public.list_group_handicaps(uuid) from public, anon, authenticated;
grant execute on function public.list_group_handicaps(uuid) to authenticated;

revoke all on function public.confirm_attendance(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.confirm_attendance(uuid, uuid[]) to authenticated;

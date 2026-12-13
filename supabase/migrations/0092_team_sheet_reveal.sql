-- T-055x A+C: 조편성 공개 시점 · 대상·권한 (FR-B15, SCR-206·424)
-- start_course는 1~20자 문자열('코스명 OUT') 유지. course_id+half 분리는 표시 파서·스코어카드 코스 id로 충분해 이 PR에서 하지 않는다.

-- ── 열·기본값 ──────────────────────────────────────────────
do $enum$
begin
  create type public.group_reveal_mode as enum ('on_finalize', 'scheduled', 'manual');
exception
  when duplicate_object then null;
end;
$enum$;

alter table public.club_settings
  add column if not exists group_reveal_default public.group_reveal_mode not null default 'on_finalize',
  add column if not exists group_makers uuid[] not null default '{}';

alter table public.club_members
  add column if not exists match_chair boolean not null default false;

alter table public.team_sheets
  add column if not exists reveal_mode public.group_reveal_mode not null default 'on_finalize',
  add column if not exists reveal_at timestamptz,
  add column if not exists revealed_at timestamptz;

create index if not exists team_sheets_reveal_due_idx
  on public.team_sheets (reveal_at)
  where status = 'final' and revealed_at is null and reveal_mode = 'scheduled';

comment on column public.club_settings.group_makers is
  '골프 조편성 가능 회원. 운영진·경기위원장과 별도. 비골프는 team_making_policy를 쓴다';
comment on column public.club_members.match_chair is
  '골프 경기위원장. 클럽 단위로 조편성 가능';

-- 기존 클럽: 정책 → group_makers 스냅샷. event_facilitators는 복사하지 않음.
update public.club_settings s
set group_makers = case s.team_making_policy
  when 'admins_and_facilitators' then coalesce((
    select array_agg(m.user_id)
    from public.club_members m
    where m.club_id = s.club_id and m.status = 'active' and m.is_facilitator
  ), '{}')
  when 'all_members' then coalesce((
    select array_agg(m.user_id)
    from public.club_members m
    where m.club_id = s.club_id and m.status = 'active'
  ), '{}')
  else '{}'
end
where s.group_makers = '{}';

-- 이미 확정된 표는 공개된 것으로 본다
update public.team_sheets
set revealed_at = coalesce(revealed_at, updated_at, now()),
    reveal_mode = coalesce(reveal_mode, 'on_finalize')
where status = 'final' and revealed_at is null;

-- ── 공개 여부 헬퍼 (RLS) ───────────────────────────────────
create or replace function public.team_sheet_is_revealed(
  p_mode public.group_reveal_mode,
  p_reveal_at timestamptz,
  p_revealed_at timestamptz
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_revealed_at is not null
    or (
      p_mode = 'scheduled'
      and p_reveal_at is not null
      and p_reveal_at <= now()
    );
$$;

revoke all on function public.team_sheet_is_revealed(public.group_reveal_mode, timestamptz, timestamptz)
  from public, anon, authenticated;
grant execute on function public.team_sheet_is_revealed(public.group_reveal_mode, timestamptz, timestamptz)
  to authenticated, service_role;

-- ── can_make_teams: 골프는 운영진·경기위원장·group_makers, 그 외는 기존 정책 ─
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
    when c.sport = 'golf' then
      exists (
        select 1 from public.club_members m
        where m.club_id = e.club_id
          and m.user_id = auth.uid()
          and m.status = 'active'
          and m.match_chair
      )
      or (
        public.is_club_member(e.club_id)
        and exists (
          select 1 from public.club_settings gs
          where gs.club_id = e.club_id
            and auth.uid() = any (gs.group_makers)
        )
      )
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
  join public.clubs c on c.id = e.club_id
  join public.club_settings s on s.club_id = e.club_id
  where e.id = p_event;
$$;

revoke all on function public.can_make_teams(uuid) from public, anon, authenticated;
grant execute on function public.can_make_teams(uuid) to authenticated, service_role;

-- 출석 명단: 편짜기 권한 또는 그 일정 진행자 (종목 무관)
create or replace function public.can_manage_attendance(p_event uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.can_make_teams(p_event), false)
    or exists (
      select 1 from public.event_facilitators f
      where f.event_id = p_event
        and f.user_id = auth.uid()
    );
$$;

revoke all on function public.can_manage_attendance(uuid) from public, anon, authenticated;
grant execute on function public.can_manage_attendance(uuid) to authenticated, service_role;

-- ── RLS: 회원은 확정+공개된 표만 ────────────────────────────────
drop policy if exists team_sheets_select on public.team_sheets;
create policy team_sheets_select on public.team_sheets
  for select using (
    public.can_make_teams(event_id)
    or (
      public.is_club_member(club_id)
      and status = 'final'
      and public.team_sheet_is_revealed(reveal_mode, reveal_at, revealed_at)
    )
  );

drop policy if exists team_slots_select on public.team_slots;
create policy team_slots_select on public.team_slots
  for select using (
    exists (
      select 1 from public.team_sheets s
      where s.id = sheet_id
        and (
          public.can_make_teams(s.event_id)
          or (
            public.is_club_member(s.club_id)
            and s.status = 'final'
            and public.team_sheet_is_revealed(s.reveal_mode, s.reveal_at, s.revealed_at)
          )
        )
    )
  );

drop policy if exists team_sheet_groups_select on public.team_sheet_groups;
create policy team_sheet_groups_select on public.team_sheet_groups
  for select using (
    exists (
      select 1 from public.team_sheets s
      where s.id = team_sheet_groups.sheet_id
        and (
          public.can_make_teams(s.event_id)
          or (
            public.is_club_member(s.club_id)
            and s.status = 'final'
            and public.team_sheet_is_revealed(s.reveal_mode, s.reveal_at, s.revealed_at)
          )
        )
    )
  );

-- ── 공개 알림 (authenticated 미부여) ───────────────────────
create or replace function public._notify_team_sheet_revealed(p_sheet_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_club uuid;
  v_event uuid;
  v_title text;
begin
  select s.club_id, s.event_id, e.title
    into v_club, v_event, v_title
  from public.team_sheets s
  join public.events e on e.id = s.event_id
  where s.id = p_sheet_id;
  if v_event is null then
    return;
  end if;
  perform public.enqueue_club_notification(
    v_club,
    'team.revealed',
    'push.team.revealed.title',
    'push.team.revealed.body',
    jsonb_build_object('event_id', v_event, 'title', v_title),
    '/event/' || v_event::text,
    'team.revealed:' || p_sheet_id::text
  );
end;
$$;

revoke all on function public._notify_team_sheet_revealed(uuid) from public, anon, authenticated;

-- ── finalize: 공개 방식 선택 ────────────────────────────────
drop function if exists public.finalize_team_sheet(uuid);

create or replace function public.finalize_team_sheet(
  p_sheet_id uuid,
  p_reveal jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sheet public.team_sheets%rowtype;
  v_mode public.group_reveal_mode;
  v_at timestamptz;
  v_default public.group_reveal_mode;
  v_prev timestamptz;
  v_next timestamptz;
begin
  select * into v_sheet from public.team_sheets where id = p_sheet_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.can_make_teams(v_sheet.event_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  select group_reveal_default into v_default
  from public.club_settings where club_id = v_sheet.club_id;

  begin
    v_mode := coalesce(
      nullif(p_reveal->>'mode', '')::public.group_reveal_mode,
      v_default,
      'on_finalize'::public.group_reveal_mode
    );
  exception
    when invalid_text_representation then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end;

  v_at := nullif(p_reveal->>'at', '')::timestamptz;
  if v_mode = 'scheduled' and v_at is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if v_mode <> 'scheduled' then
    v_at := null;
  end if;

  v_prev := v_sheet.revealed_at;
  v_next := case
    when v_prev is not null then v_prev
    when v_mode = 'on_finalize' then now()
    when v_mode = 'scheduled' and v_at <= now() then now()
    else null
  end;

  update public.team_sheets
  set status = 'final',
      reveal_mode = v_mode,
      reveal_at = v_at,
      revealed_at = v_next,
      updated_by = auth.uid(),
      updated_at = now(),
      version = version + 1
  where id = p_sheet_id;

  if v_prev is null and v_next is not null then
    perform public._notify_team_sheet_revealed(p_sheet_id);
  end if;
end;
$$;

revoke all on function public.finalize_team_sheet(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.finalize_team_sheet(uuid, jsonb) to authenticated;

create or replace function public.reveal_team_sheet(p_sheet_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sheet public.team_sheets%rowtype;
begin
  select * into v_sheet from public.team_sheets where id = p_sheet_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.can_make_teams(v_sheet.event_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_sheet.status <> 'final' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if v_sheet.revealed_at is not null then
    return;
  end if;
  update public.team_sheets
  set revealed_at = now(), updated_by = auth.uid(), updated_at = now()
  where id = p_sheet_id;
  perform public._notify_team_sheet_revealed(p_sheet_id);
end;
$$;

revoke all on function public.reveal_team_sheet(uuid) from public, anon, authenticated;
grant execute on function public.reveal_team_sheet(uuid) to authenticated;

create or replace function public.reveal_due_team_sheets()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_count int := 0;
begin
  for v_id in
    select s.id
    from public.team_sheets s
    where s.status = 'final'
      and s.revealed_at is null
      and s.reveal_mode = 'scheduled'
      and s.reveal_at is not null
      and s.reveal_at <= now()
  loop
    update public.team_sheets
    set revealed_at = now(), updated_at = now()
    where id = v_id and revealed_at is null;
    if found then
      perform public._notify_team_sheet_revealed(v_id);
      v_count := v_count + 1;
    end if;
  end loop;
  return v_count;
end;
$$;

revoke all on function public.reveal_due_team_sheets() from public, anon, authenticated;
grant execute on function public.reveal_due_team_sheets() to service_role;

do $cron$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    begin
      perform cron.unschedule(j.jobid)
      from cron.job j
      where j.jobname = 'reveal-due-team-sheets-every-1m';
    exception
      when others then
        null;
    end;
    perform cron.schedule(
      'reveal-due-team-sheets-every-1m',
      '* * * * *',
      $job$select public.reveal_due_team_sheets()$job$
    );
  end if;
exception
  when others then
    null;
end;
$cron$;

-- ── list_event_players / list_group_handicaps: 골프만 going ∪ attendance
create or replace function public.list_event_players(p_event_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_club uuid;
  v_sport public.sport_code;
  v_has_attendance boolean;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;

  select e.club_id, c.sport
    into v_club, v_sport
  from public.events e
  join public.clubs c on c.id = e.club_id
  where e.id = p_event_id;
  if v_club is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_member(v_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  if v_sport = 'golf' then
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
            ids.user_id,
            coalesce(nullif(cm.display_name, ''), p.nickname) as name,
            p.is_placeholder
          from (
            select a.user_id from public.attendance a where a.event_id = p_event_id
            union
            select r.user_id from public.event_rsvps r
            where r.event_id = p_event_id and r.status = 'going'
          ) ids
          join public.profiles p on p.id = ids.user_id
          left join public.club_members cm
            on cm.club_id = v_club and cm.user_id = ids.user_id
        ) x
      ),
      '[]'::jsonb
    );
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

revoke all on function public.list_event_players(uuid) from public, anon, authenticated;
grant execute on function public.list_event_players(uuid) to authenticated;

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
  v_sport public.sport_code;
  v_has_attendance boolean;
begin
  if auth.uid() is null then
    raise exception 'UNAUTHORIZED' using errcode = 'P0001';
  end if;

  select e.club_id,
         case when e.round_kind = 'field' then 'handicap_field' else 'handicap_screen' end::public.rating_metric,
         c.sport
    into v_club, v_metric, v_sport
  from public.events e
  join public.clubs c on c.id = e.club_id
  where e.id = p_event;
  if v_club is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.can_make_teams(p_event) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  if v_sport = 'golf' then
    return query
    select ids.user_id,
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
    from (
      select a.user_id from public.attendance a where a.event_id = p_event
      union
      select r.user_id from public.event_rsvps r
      where r.event_id = p_event and r.status = 'going'
    ) ids
    left join public.handicap_snapshots hs on hs.event_id = p_event and hs.user_id = ids.user_id
    left join public.player_ratings pr
      on pr.club_id = v_club and pr.user_id = ids.user_id and pr.metric = v_metric;
    return;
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

revoke all on function public.list_group_handicaps(uuid) from public, anon, authenticated;
grant execute on function public.list_group_handicaps(uuid) to authenticated;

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
  if not public.can_manage_attendance(p_event_id) then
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
  if not public.can_manage_attendance(p_event_id) then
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
    perform public.award_xp(v_event.club_id, v_uid_row, 'attend', p_event_id);
    perform public._maybe_award_attend_badges(v_event.club_id, v_uid_row);
  end loop;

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

revoke all on function public.confirm_attendance(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.confirm_attendance(uuid, uuid[]) to authenticated;

-- ── get_event_detail: 미공개 편성 상태를 회원에게 숨김 ─────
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
        select case
          when public.can_make_teams(e.id) then s.status
          when s.status = 'final'
            and public.team_sheet_is_revealed(s.reveal_mode, s.reveal_at, s.revealed_at)
            then s.status
          else null
        end
        from team_sheets s
        where s.event_id = e.id
        order by s.updated_at desc
        limit 1
      )
    )
    from events e where e.id = p_event_id
  );
end;
$$;

revoke all on function public.get_event_detail(uuid) from public, anon, authenticated;
grant execute on function public.get_event_detail(uuid) to authenticated;

-- ── list_club_members: match_chair (JSON 끝 필드) ───────────
create or replace function public.list_club_members(p_club_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_club_member(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  return coalesce(
    (
      select jsonb_agg(row_to_json(x)::jsonb order by x.role, x.name)
      from (
        select
          m.user_id,
          m.role,
          m.level,
          m.is_facilitator,
          coalesce(m.display_name, p.nickname) as name,
          p.avatar_path,
          m.match_chair
        from public.club_members m
        join public.profiles p on p.id = m.user_id
        where m.club_id = p_club_id and m.status = 'active'
      ) x
    ),
    '[]'::jsonb
  );
end;
$$;

revoke all on function public.list_club_members(uuid) from public, anon, authenticated;
grant execute on function public.list_club_members(uuid) to authenticated;

-- ── update_club_settings: group_reveal_default · group_makers · match_chair_ids
create or replace function public.update_club_settings(p_club_id uuid, p_patch jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.club_settings%rowtype;
  v_key text;
  v_allowed text[] := array[
    'join_mode','invite_policy','require_real_name','visibility','public_slug',
    'auto_confirm_hours','team_making_policy','jokgu_players','jokgu_sets_to_win',
    'jokgu_points_per_set','jokgu_deuce_cap','operation_mode','readonly_share',
    'golf_tee_interval_min','golf_split_min_groups','golf_course_labels',
    'bm_formats','bm_grades','bm_rules',
    'group_reveal_default','group_makers','match_chair_ids'
  ];
  v_interval int;
  v_split int;
  v_labels text[];
  v_formats jsonb;
  v_grades text[];
  v_rules jsonb;
  v_makers uuid[];
  v_chairs uuid[];
  v_reveal public.group_reveal_mode;
begin
  if not public.is_club_admin(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  for v_key in select jsonb_object_keys(p_patch) loop
    if not (v_key = any (v_allowed)) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end loop;

  if p_patch ? 'golf_tee_interval_min' then
    if jsonb_typeof(p_patch->'golf_tee_interval_min') <> 'number' then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    v_interval := (p_patch->>'golf_tee_interval_min')::numeric;
    if v_interval::numeric <> (p_patch->>'golf_tee_interval_min')::numeric
       or v_interval not between 5 and 15 then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end if;

  if p_patch ? 'golf_split_min_groups' then
    if jsonb_typeof(p_patch->'golf_split_min_groups') <> 'number' then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    v_split := (p_patch->>'golf_split_min_groups')::numeric;
    if v_split::numeric <> (p_patch->>'golf_split_min_groups')::numeric
       or v_split not between 2 and 30 then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end if;

  if p_patch ? 'golf_course_labels' then
    if jsonb_typeof(p_patch->'golf_course_labels') <> 'array'
       or jsonb_array_length(p_patch->'golf_course_labels') <> 2
       or exists (
         select 1 from jsonb_array_elements(p_patch->'golf_course_labels') e
         where jsonb_typeof(e) <> 'string'
       ) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    v_labels := array(
      select btrim(x) from jsonb_array_elements_text(p_patch->'golf_course_labels') with ordinality as t(x, n)
      order by n
    );
    if char_length(v_labels[1]) not between 1 and 20 or char_length(v_labels[2]) not between 1 and 20 then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end if;

  if p_patch ? 'bm_formats' then
    v_formats := p_patch->'bm_formats';
    if not public._bm_validate_formats(v_formats) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    v_formats := (
      select jsonb_agg(
        jsonb_build_object(
          'id', btrim(e->>'id'),
          'label', btrim(e->>'label'),
          'points', (e->>'points')::int,
          'games_to_win', (e->>'games_to_win')::int,
          'deuce_cap', case
            when e ? 'deuce_cap' and e->'deuce_cap' is not null and jsonb_typeof(e->'deuce_cap') = 'number'
              then (e->>'deuce_cap')::int
            else null
          end
        )
        order by ord
      )
      from jsonb_array_elements(v_formats) with ordinality as t(e, ord)
    );
  end if;

  if p_patch ? 'bm_grades' then
    if jsonb_typeof(p_patch->'bm_grades') <> 'array' then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    v_grades := array(
      select btrim(x) from jsonb_array_elements_text(p_patch->'bm_grades') with ordinality as t(x, n)
      order by n
    );
    if not public._bm_validate_grades(v_grades) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    if exists (
      select 1 from public.member_grades mg
      where mg.club_id = p_club_id
        and not (mg.grade = any (v_grades))
    ) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end if;

  if p_patch ? 'bm_rules' then
    v_rules := p_patch->'bm_rules';
    if not public._bm_validate_rules(v_rules) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end if;

  if p_patch ? 'group_reveal_default' then
    begin
      v_reveal := (p_patch->>'group_reveal_default')::public.group_reveal_mode;
    exception
      when invalid_text_representation then
        raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end;
  end if;

  if p_patch ? 'group_makers' then
    if jsonb_typeof(p_patch->'group_makers') <> 'array' then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    begin
      v_makers := array(
        select distinct x::uuid
        from jsonb_array_elements_text(p_patch->'group_makers') as t(x)
      );
    exception
      when invalid_text_representation then
        raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end;
    if cardinality(v_makers) > 200 then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    if exists (
      select 1 from unnest(v_makers) as u
      where not exists (
        select 1 from public.club_members m
        where m.club_id = p_club_id and m.user_id = u and m.status = 'active'
      )
    ) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end if;

  if p_patch ? 'match_chair_ids' then
    if jsonb_typeof(p_patch->'match_chair_ids') <> 'array' then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    begin
      v_chairs := array(
        select distinct x::uuid
        from jsonb_array_elements_text(p_patch->'match_chair_ids') as t(x)
      );
    exception
      when invalid_text_representation then
        raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end;
    if cardinality(v_chairs) > 20 then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    if exists (
      select 1 from unnest(v_chairs) as u
      where not exists (
        select 1 from public.club_members m
        where m.club_id = p_club_id and m.user_id = u and m.status = 'active'
      )
    ) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end if;

  update public.club_settings s
  set
    join_mode = coalesce(p_patch->>'join_mode', s.join_mode),
    invite_policy = coalesce(p_patch->>'invite_policy', s.invite_policy),
    require_real_name = coalesce((p_patch->>'require_real_name')::boolean, s.require_real_name),
    visibility = coalesce(p_patch->>'visibility', s.visibility),
    public_slug = case when p_patch ? 'public_slug' then nullif(p_patch->>'public_slug','') else s.public_slug end,
    auto_confirm_hours = coalesce((p_patch->>'auto_confirm_hours')::int, s.auto_confirm_hours),
    team_making_policy = coalesce((p_patch->>'team_making_policy')::public.team_policy, s.team_making_policy),
    jokgu_players = coalesce((p_patch->>'jokgu_players')::int, s.jokgu_players),
    jokgu_sets_to_win = coalesce((p_patch->>'jokgu_sets_to_win')::int, s.jokgu_sets_to_win),
    jokgu_points_per_set = coalesce((p_patch->>'jokgu_points_per_set')::int, s.jokgu_points_per_set),
    jokgu_deuce_cap = case when p_patch ? 'jokgu_deuce_cap' then (p_patch->>'jokgu_deuce_cap')::int else s.jokgu_deuce_cap end,
    operation_mode = coalesce(p_patch->>'operation_mode', s.operation_mode),
    readonly_share = coalesce(p_patch->>'readonly_share', s.readonly_share),
    golf_tee_interval_min = coalesce(v_interval::smallint, s.golf_tee_interval_min),
    golf_split_min_groups = coalesce(v_split::smallint, s.golf_split_min_groups),
    golf_course_labels = coalesce(v_labels, s.golf_course_labels),
    bm_formats = coalesce(v_formats, s.bm_formats),
    bm_grades = coalesce(v_grades, s.bm_grades),
    bm_rules = coalesce(v_rules, s.bm_rules),
    group_reveal_default = coalesce(v_reveal, s.group_reveal_default),
    group_makers = coalesce(v_makers, s.group_makers),
    updated_at = now()
  where s.club_id = p_club_id
  returning * into v_row;

  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;

  if p_patch ? 'match_chair_ids' then
    update public.club_members m
    set match_chair = (m.user_id = any (v_chairs))
    where m.club_id = p_club_id;
  end if;

  insert into public.audit_logs (club_id, actor_id, action, target, after)
  values (p_club_id, auth.uid(), 'settings.update', p_club_id::text, p_patch);

  return to_jsonb(v_row);
end;
$$;

revoke all on function public.update_club_settings(uuid, jsonb) from public, anon;
grant execute on function public.update_club_settings(uuid, jsonb) to authenticated;

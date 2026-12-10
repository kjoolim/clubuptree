-- T-043a: 골프 조편성 보강 (FR-B13·B15·B17, SCR-206, 감사 2026-12-10 §2.5·3.3-3)
-- 1) 조별 티타임·시작 코스  2) 조편성용 핸디(대회 고정 핸디 → 클럽 핸디캡)  3) 4인 10조(40명)까지

-- 40명을 한 번에 짜려면 4인 10조가 필요하다. 여유를 두고 12조까지.
alter table public.team_sheets drop constraint team_sheets_team_count_check;
alter table public.team_sheets
  add constraint team_sheets_team_count_check check (team_count between 2 and 12);

create table public.team_sheet_groups (
  sheet_id uuid not null references public.team_sheets on delete cascade,
  group_no int not null check (group_no between 1 and 12),
  tee_time timestamptz,
  start_course text check (start_course is null or char_length(start_course) between 1 and 20),
  primary key (sheet_id, group_no)
);
comment on table public.team_sheet_groups is '골프 조별 티타임·시작 코스 (save_team_sheet로만 쓴다)';

alter table public.team_sheet_groups enable row level security;
create policy team_sheet_groups_select on public.team_sheet_groups
  for select using (
    exists (
      select 1 from public.team_sheets s
      where s.id = team_sheet_groups.sheet_id and public.is_club_member(s.club_id)
    )
  );
-- 쓰기 정책 없음: save_team_sheet(security definer)만 쓴다

revoke all on table public.team_sheet_groups from public, anon, authenticated;
grant select on table public.team_sheet_groups to authenticated;

-- save_team_sheet: 'groups' 키가 있으면 조별 티타임·코스를 통째로 바꾼다(없으면 그대로 둔다)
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
  v_team_count int;
  v_slot jsonb;
  v_group jsonb;
  v_group_no int;
  v_course text;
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

  if coalesce((p_payload->>'team_count')::int, 2) not between 2 and 12 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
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
    returning id, version, team_count into v_sheet_id, v_version, v_team_count;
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
    returning s.id, s.version, s.team_count into v_sheet_id, v_version, v_team_count;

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

  if p_payload ? 'groups' then
    delete from public.team_sheet_groups where sheet_id = v_sheet_id;
    for v_group in select * from jsonb_array_elements(coalesce(p_payload->'groups', '[]'::jsonb))
    loop
      v_group_no := (v_group->>'group_no')::int;
      v_course := nullif(btrim(coalesce(v_group->>'start_course', '')), '');
      if v_group_no is null or v_group_no < 1 or v_group_no > v_team_count
        or (v_course is not null and char_length(v_course) > 20) then
        raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
      end if;
      insert into public.team_sheet_groups (sheet_id, group_no, tee_time, start_course)
      values (v_sheet_id, v_group_no, nullif(v_group->>'tee_time', '')::timestamptz, v_course);
    end loop;
  end if;

  return jsonb_build_object('sheet_id', v_sheet_id, 'version', v_version);
end;
$$;

-- 조편성에 쓰는 핸디 (05_API Edge groups-balance: "핸디 스냅샷 또는 클럽 핸디캡 기준")
-- 참석(going) 회원마다: 대회 고정 핸디가 있으면 그 값, 없으면 일정의 스크린/필드 클럽 핸디캡.
-- 둘 다 없으면 handicap null · provisional true (core resolveGroupHandicaps가 클럽 평균으로 채운다)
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

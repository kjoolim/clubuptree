-- CLU-174 / FR-B12·B17: 회원 수동 핸디(member_fixed_handicaps) 검증·골프 가드
-- 조편성 list_group_handicaps 우선순위: 대회 스냅샷 > 수동 고정 > 클럽 핸디캡(계산)

-- 값 범위·소수 1자리 (운영진 수동 입력·조편성용). 기존 행이 있으면 위반하면 마이그레이션 실패.
alter table public.member_fixed_handicaps
  drop constraint if exists member_fixed_handicaps_value_range;

alter table public.member_fixed_handicaps
  add constraint member_fixed_handicaps_value_range
  check (value >= 0 and value <= 54 and value = round(value, 1));

comment on table public.member_fixed_handicaps is
  '골프 클럽 회원별 수동(고정) 핸디. 조편성·핸디 정책 base=fixed에서 사용. 범위 0~54, 소수 1자리.';

comment on column public.member_fixed_handicaps.value is
  '수동 핸디(0~54, 소수 1자리). 조편성 list_group_handicaps에서 클럽 핸디캡(계산)보다 우선.';

-- ── 운영진 전용: 수동 핸디 설정·삭제 (골프만) ──
create or replace function public.set_member_fixed_handicap(
  p_club_id uuid,
  p_user_id uuid,
  p_value numeric
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_sport public.sport_code;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if p_club_id is null or p_user_id is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  select c.sport into v_sport from public.clubs c where c.id = p_club_id;
  if v_sport is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_sport <> 'golf' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  if not exists (
    select 1
    from public.club_members m
    where m.club_id = p_club_id
      and m.user_id = p_user_id
      and m.status = 'active'
  ) then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;

  -- null → 수동 핸디 삭제 (계산 핸디만 쓰게)
  if p_value is null then
    delete from public.member_fixed_handicaps
    where club_id = p_club_id and user_id = p_user_id;
    return;
  end if;

  if p_value < 0 or p_value > 54 or p_value <> round(p_value, 1) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  insert into public.member_fixed_handicaps (club_id, user_id, value, set_by)
  values (p_club_id, p_user_id, p_value, v_uid)
  on conflict (club_id, user_id) do update
    set value = excluded.value,
        set_by = v_uid,
        set_at = now();
end;
$$;

revoke all on function public.set_member_fixed_handicap(uuid, uuid, numeric)
  from public, anon, authenticated;
grant execute on function public.set_member_fixed_handicap(uuid, uuid, numeric)
  to authenticated;

-- ── 조편성 핸디: 스냅샷 > 수동(fixed) > 클럽 핸디캡(계산) ──
-- 반환 시그니처는 0099와 동일 (gender 포함). drop 후 재생성.
drop function if exists public.list_group_handicaps(uuid);

create or replace function public.list_group_handicaps(p_event uuid)
returns table (user_id uuid, handicap numeric, source text, provisional boolean, gender text)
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

  -- 우선순위(CLU-174): handicap_snapshots > member_fixed_handicaps > player_ratings
  if v_sport = 'golf' then
    return query
    select ids.user_id,
           coalesce(hs.final_value, mf.value, pr.value),
           case
             when hs.user_id is not null then 'snapshot'
             when mf.user_id is not null then 'fixed'
             when pr.user_id is not null then v_metric::text
             else null
           end,
           case
             when hs.user_id is not null then false
             when mf.user_id is not null then false
             when pr.user_id is not null then pr.provisional
             else true
           end,
           mp.gender
    from (
      select a.user_id from public.attendance a where a.event_id = p_event
      union
      select r.user_id from public.event_rsvps r
      where r.event_id = p_event and r.status = 'going'
    ) ids
    left join public.handicap_snapshots hs
      on hs.event_id = p_event and hs.user_id = ids.user_id
    left join public.member_fixed_handicaps mf
      on mf.club_id = v_club and mf.user_id = ids.user_id
    left join public.player_ratings pr
      on pr.club_id = v_club and pr.user_id = ids.user_id and pr.metric = v_metric
    left join public.member_private mp
      on mp.club_id = v_club and mp.user_id = ids.user_id;
    return;
  end if;

  select exists (
    select 1 from public.attendance a where a.event_id = p_event
  ) into v_has_attendance;

  -- 비골프: gender null. 수동 핸디는 골프 전용이나 join은 무해(행 없음).
  if v_has_attendance then
    return query
    select a.user_id,
           coalesce(hs.final_value, mf.value, pr.value),
           case
             when hs.user_id is not null then 'snapshot'
             when mf.user_id is not null then 'fixed'
             when pr.user_id is not null then v_metric::text
             else null
           end,
           case
             when hs.user_id is not null then false
             when mf.user_id is not null then false
             when pr.user_id is not null then pr.provisional
             else true
           end,
           null::text
    from public.attendance a
    left join public.handicap_snapshots hs
      on hs.event_id = p_event and hs.user_id = a.user_id
    left join public.member_fixed_handicaps mf
      on mf.club_id = v_club and mf.user_id = a.user_id
    left join public.player_ratings pr
      on pr.club_id = v_club and pr.user_id = a.user_id and pr.metric = v_metric
    where a.event_id = p_event;
    return;
  end if;

  return query
  select r.user_id,
         coalesce(hs.final_value, mf.value, pr.value),
         case
           when hs.user_id is not null then 'snapshot'
           when mf.user_id is not null then 'fixed'
           when pr.user_id is not null then v_metric::text
           else null
         end,
         case
           when hs.user_id is not null then false
           when mf.user_id is not null then false
           when pr.user_id is not null then pr.provisional
           else true
         end,
         null::text
  from public.event_rsvps r
  left join public.handicap_snapshots hs
    on hs.event_id = p_event and hs.user_id = r.user_id
  left join public.member_fixed_handicaps mf
    on mf.club_id = v_club and mf.user_id = r.user_id
  left join public.player_ratings pr
    on pr.club_id = v_club and pr.user_id = r.user_id and pr.metric = v_metric
  where r.event_id = p_event
    and r.status = 'going';
end;
$$;

comment on function public.list_group_handicaps(uuid) is
  '조편성용 회원 핸디. 우선순위: 대회 스냅샷 > 수동(member_fixed_handicaps) > 클럽 핸디캡(player_ratings). source=snapshot|fixed|handicap_screen|handicap_field.';

revoke all on function public.list_group_handicaps(uuid) from public, anon, authenticated;
grant execute on function public.list_group_handicaps(uuid) to authenticated;

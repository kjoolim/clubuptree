-- CLU-207: 경기 상세에서 골프장·OUT/IN 코스를 나중에 지정한다.
-- golf_rounds는 authenticated에 SELECT만 있어(0048) 클라이언트 직접 update 불가.
-- hole_pars 스냅샷·course_name·holes·par는 기록 보존(FR-A25)으로 바꾸지 않는다.
-- FR-B10·B28, SCR-204, 05_API §2.0a

create function public.set_golf_round_courses(
  p_match_id uuid,
  p_venue_id uuid,
  p_front_course_id uuid,
  p_back_course_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_match public.matches%rowtype;
  v_round public.golf_rounds%rowtype;
  v_front public.golf_venue_courses%rowtype;
  v_back public.golf_venue_courses%rowtype;
  v_back_holes int := 0;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if p_match_id is null or p_venue_id is null or p_front_course_id is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select * into v_match from public.matches where id = p_match_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_match.sport is distinct from 'golf' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if v_match.status = 'void' then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;
  -- 운영진 또는 입력자. 회원 화면 숨김만으로 권한을 두지 않는다.
  if not public.is_club_admin(v_match.club_id)
     and v_match.entered_by is distinct from v_uid then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if not public.is_club_member(v_match.club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  select * into v_round from public.golf_rounds where match_id = p_match_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_round.round_kind is distinct from 'field' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  if not exists (select 1 from public.golf_venues where id = p_venue_id) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select * into v_front
  from public.golf_venue_courses
  where id = p_front_course_id
    and venue_id = p_venue_id
    and status = 'active';
  if not found then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  if p_back_course_id is not null then
    select * into v_back
    from public.golf_venue_courses
    where id = p_back_course_id
      and venue_id = p_venue_id
      and status = 'active';
    if not found then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    v_back_holes := v_back.holes;
  end if;

  -- 이미 저장된 홀 수와 맞을 때만 연결. 기록(holes·par)은 그대로 둔다.
  -- PL/pgSQL IF 안에서 CASE … THEN 은 IF 본문 시작으로 오인되므로 변수로 합친다.
  if v_round.holes <> v_front.holes + v_back_holes then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if v_round.holes = 18 and p_back_course_id is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if v_round.holes = 9 and p_back_course_id is not null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  update public.golf_rounds
  set venue_id = p_venue_id,
      front_course_id = p_front_course_id,
      back_course_id = p_back_course_id
  where match_id = p_match_id;

  return p_match_id;
end;
$$;

comment on function public.set_golf_round_courses(uuid, uuid, uuid, uuid) is
  '필드 라운드에 골프장·전반/후반 코스를 지정한다. 스냅샷 hole_pars는 유지. CLU-207';

revoke all on function public.set_golf_round_courses(uuid, uuid, uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.set_golf_round_courses(uuid, uuid, uuid, uuid)
  to authenticated;

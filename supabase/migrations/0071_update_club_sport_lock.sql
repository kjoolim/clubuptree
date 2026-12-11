-- T-007c 후속: update_club 종목 잠금을 경기 기록뿐 아니라 종목 전용 데이터에도 적용
-- (핸디 정책·고정 핸디·저장된 조편성 조건·편짜기/조편성 시트·종목 지정 시상·골프 일정 필드)
-- 0070_golf_course_contrib 머지 후 main 마지막 0070 + 1. 0067 update_club은 유지하고 함수만 교체.

-- 잠금 판정 한곳 (update_club · 화면 조회 공용)
create or replace function public.is_club_sport_locked(p_club_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  -- 비회원에게 존재 여부를 알려 주지 않는다
  if not public.is_club_member(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  return exists (select 1 from public.matches m where m.club_id = p_club_id)
    or exists (select 1 from public.handicap_policies h where h.club_id = p_club_id)
    or exists (select 1 from public.member_fixed_handicaps f where f.club_id = p_club_id)
    or exists (select 1 from public.saved_group_constraints s where s.club_id = p_club_id)
    or exists (select 1 from public.team_sheets t where t.club_id = p_club_id)
    or exists (
      select 1 from public.award_types a
      where a.club_id = p_club_id and a.sport is not null
    )
    or exists (
      select 1 from public.events e
      where e.club_id = p_club_id
        and (e.round_kind is not null or e.handicap_policy_id is not null)
    );
end;
$$;

revoke all on function public.is_club_sport_locked(uuid) from public, anon, authenticated;
grant execute on function public.is_club_sport_locked(uuid) to authenticated;

create or replace function public.update_club(p_club_id uuid, p_patch jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_before public.clubs;
  v_after public.clubs;
  v_name text;
  v_intro text;
  v_region text;
  v_color text;
  v_sport public.sport_code;
begin
  if v_uid is null then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  -- 같은 클럽의 종목 변경과 경기 입력이 엇갈리지 않게 클럽 줄을 잠근다
  select * into v_before from public.clubs where id = p_club_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;

  v_name := coalesce(btrim(p_patch->>'name'), v_before.name);
  if char_length(v_name) not between 2 and 30 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  if p_patch ? 'intro' then
    v_intro := nullif(btrim(p_patch->>'intro'), '');
    if char_length(v_intro) > 200 then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  else
    v_intro := v_before.intro;
  end if;

  if p_patch ? 'region' then
    v_region := nullif(btrim(p_patch->>'region'), '');
    if char_length(v_region) > 30 then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  else
    v_region := v_before.region;
  end if;

  v_color := coalesce(p_patch->>'theme_color', v_before.theme_color);
  if v_color !~ '^#[0-9A-Fa-f]{6}$' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  if p_patch ? 'sport' then
    if (p_patch->>'sport') not in ('golf', 'jokgu') then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    v_sport := (p_patch->>'sport')::public.sport_code;
  else
    v_sport := v_before.sport;
  end if;
  if v_sport <> v_before.sport and public.is_club_sport_locked(p_club_id) then
    raise exception 'SPORT_LOCKED' using errcode = 'P0001';
  end if;

  update public.clubs
  set name = v_name,
      intro = v_intro,
      region = v_region,
      theme_color = v_color,
      sport = v_sport
  where id = p_club_id
  returning * into v_after;

  if (v_before.name, v_before.intro, v_before.region, v_before.theme_color, v_before.sport)
     is distinct from (v_after.name, v_after.intro, v_after.region, v_after.theme_color, v_after.sport) then
    insert into public.audit_logs (club_id, actor_id, action, target, before, after)
    values (
      p_club_id, v_uid, 'club.update', p_club_id::text,
      jsonb_build_object('name', v_before.name, 'intro', v_before.intro, 'region', v_before.region,
                         'theme_color', v_before.theme_color, 'sport', v_before.sport),
      jsonb_build_object('name', v_after.name, 'intro', v_after.intro, 'region', v_after.region,
                         'theme_color', v_after.theme_color, 'sport', v_after.sport)
    );
  end if;

  return jsonb_build_object(
    'id', v_after.id,
    'name', v_after.name,
    'sport', v_after.sport,
    'region', v_after.region,
    'intro', v_after.intro,
    'theme_color', v_after.theme_color
  );
end;
$$;

revoke all on function public.update_club(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.update_club(uuid, jsonb) to authenticated;

-- T-007c: 클럽 기본 정보 수정 (FR-A01, FR-E01 일부, SCR-424a)
-- 이름·소개·지역·클럽 색(글자 엠블럼 색)·종목. 종목은 경기 기록이 하나라도 있으면 못 바꾼다.
-- 지난 기록·공유 카드는 클럽 id로 이어지므로 이름을 바꿔도 그대로다.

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
  if v_sport <> v_before.sport
     and exists (select 1 from public.matches where club_id = p_club_id) then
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

-- T-034: submit_jokgu_match (운영진 즉시 확정, 세트 규칙 검증)

create or replace function public._jokgu_set_complete(
  p_s1 int,
  p_s2 int,
  p_points int,
  p_deuce_cap int
)
returns boolean
language plpgsql
immutable
as $$
declare
  v_max int := greatest(p_s1, p_s2);
  v_lead int := abs(p_s1 - p_s2);
begin
  if p_s1 < 0 or p_s2 < 0 then
    return false;
  end if;
  if p_deuce_cap is not null and (p_s1 > p_deuce_cap or p_s2 > p_deuce_cap) then
    return false;
  end if;
  if v_max < p_points then
    return false;
  end if;
  if v_max = p_points and v_lead >= 2 then
    return true;
  end if;
  if v_max > p_points then
    if v_lead >= 2 then
      return true;
    end if;
    if p_deuce_cap is not null and v_max = p_deuce_cap and v_lead >= 1 then
      return true;
    end if;
  end if;
  return false;
end;
$$;

create or replace function public.submit_jokgu_match(p_payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_club uuid := (p_payload->>'club_id')::uuid;
  v_event uuid := nullif(p_payload->>'event_id', '')::uuid;
  v_sheet uuid := nullif(p_payload->>'team_sheet_id', '')::uuid;
  v_played timestamptz := coalesce((p_payload->>'played_at')::timestamptz, now());
  v_key uuid := nullif(p_payload->>'idempotency_key', '')::uuid;
  v_side1 uuid[];
  v_side2 uuid[];
  v_sets jsonb;
  v_settings public.club_settings%rowtype;
  v_admin boolean;
  v_match uuid;
  v_set jsonb;
  v_s1 int;
  v_s2 int;
  v_w1 int := 0;
  v_w2 int := 0;
  v_set_no int := 0;
  v_winner int;
  u uuid;
  v_has_placeholder boolean := false;
begin
  if v_uid is null then
    raise exception 'UNAUTHORIZED' using errcode = 'P0001';
  end if;
  if v_club is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if not public.is_club_member(v_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  if v_key is not null then
    select id into v_match from public.matches where idempotency_key = v_key;
    if v_match is not null then
      return v_match;
    end if;
  end if;

  select * into v_settings from public.club_settings where club_id = v_club;
  v_admin := public.is_club_admin(v_club);

  select array_agg((x)::uuid) into v_side1
  from jsonb_array_elements_text(coalesce(p_payload->'side1', '[]'::jsonb)) as t(x);
  select array_agg((x)::uuid) into v_side2
  from jsonb_array_elements_text(coalesce(p_payload->'side2', '[]'::jsonb)) as t(x);
  v_sets := coalesce(p_payload->'sets', '[]'::jsonb);

  select exists (
    select 1
    from public.profiles p
    where p.is_placeholder
      and p.id = any(coalesce(v_side1, array[]::uuid[]) || coalesce(v_side2, array[]::uuid[]))
  ) into v_has_placeholder;

  if coalesce(array_length(v_side1, 1), 0) < 1 or coalesce(array_length(v_side2, 1), 0) < 1 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if jsonb_array_length(v_sets) < 1 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  for v_set in select * from jsonb_array_elements(v_sets)
  loop
    v_set_no := v_set_no + 1;
    v_s1 := (v_set->>'s1')::int;
    v_s2 := (v_set->>'s2')::int;
    if v_w1 >= v_settings.jokgu_sets_to_win or v_w2 >= v_settings.jokgu_sets_to_win then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    if not public._jokgu_set_complete(
      v_s1, v_s2, v_settings.jokgu_points_per_set, v_settings.jokgu_deuce_cap
    ) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    if v_s1 > v_s2 then v_w1 := v_w1 + 1; else v_w2 := v_w2 + 1; end if;
  end loop;

  if v_w1 < v_settings.jokgu_sets_to_win and v_w2 < v_settings.jokgu_sets_to_win then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  v_winner := case when v_w1 > v_w2 then 1 else 2 end;

  -- pending으로 먼저 넣고 참가자·세트 기록 후, 운영진이면 confirmed로 전환
  -- (확정 트리거가 참가자 없이 돌지 않도록)
  insert into public.matches (
    club_id, sport, event_id, team_sheet_id, played_at, status,
    entered_by, entered_as_admin, idempotency_key, auto_confirm_at
  ) values (
    v_club, 'jokgu', v_event, v_sheet, v_played,
    'pending',
    v_uid, v_admin, v_key,
    case
      when v_admin then null
      when v_has_placeholder then null -- TC-DB-RS-06: 명부 포함은 운영진 확인 필요
      when coalesce(v_settings.auto_confirm_hours, 0) <= 0 then null
      else now() + make_interval(hours => v_settings.auto_confirm_hours)
    end
  )
  returning id into v_match;

  foreach u in array v_side1 loop
    insert into public.match_participants(match_id, user_id, side, result)
    values (v_match, u, 1, case when v_winner = 1 then 1 else 0 end);
  end loop;
  foreach u in array v_side2 loop
    insert into public.match_participants(match_id, user_id, side, result)
    values (v_match, u, 2, case when v_winner = 2 then 1 else 0 end);
  end loop;

  v_set_no := 0;
  for v_set in select * from jsonb_array_elements(v_sets)
  loop
    v_set_no := v_set_no + 1;
    insert into public.jokgu_sets(match_id, set_no, side1, side2)
    values (v_match, v_set_no, (v_set->>'s1')::int, (v_set->>'s2')::int);
  end loop;

  if v_admin then
    update public.matches set status = 'confirmed' where id = v_match;
  end if;

  return v_match;
end;
$$;

revoke all on function public._jokgu_set_complete(int, int, int, int) from public, anon, authenticated;
revoke all on function public.submit_jokgu_match(jsonb) from public, anon, authenticated;
grant execute on function public.submit_jokgu_match(jsonb) to authenticated;

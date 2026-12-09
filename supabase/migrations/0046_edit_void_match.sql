-- T-038: edit_confirmed_match · void_match (운영진, 감사 로그, rebuild_ratings)

create or replace function public.edit_confirmed_match(
  p_match_id uuid,
  p_payload jsonb,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_match public.matches%rowtype;
  v_settings public.club_settings%rowtype;
  v_before jsonb;
  v_set jsonb;
  v_set_no int := 0;
  v_s1 int;
  v_s2 int;
  v_w1 int := 0;
  v_w2 int := 0;
  v_winner int;
  v_sets_before jsonb;
begin
  if v_uid is null then
    raise exception 'UNAUTHORIZED' using errcode = 'P0001';
  end if;
  if p_match_id is null or p_payload is null or nullif(trim(coalesce(p_reason, '')), '') is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_payload->'sets') is distinct from 'array' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select * into v_match from public.matches where id = p_match_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_match.status is distinct from 'confirmed' then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;
  if v_match.sport is distinct from 'jokgu' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(v_match.club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  select * into v_settings from public.club_settings where club_id = v_match.club_id;

  select coalesce(jsonb_agg(
    jsonb_build_object('set_no', js.set_no, 's1', js.side1, 's2', js.side2)
    order by js.set_no
  ), '[]'::jsonb)
  into v_sets_before
  from public.jokgu_sets js
  where js.match_id = v_match.id;

  v_before := jsonb_build_object(
    'status', v_match.status,
    'sets', v_sets_before,
    'participants', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'user_id', mp.user_id, 'side', mp.side, 'result', mp.result
      )), '[]'::jsonb)
      from public.match_participants mp where mp.match_id = v_match.id
    )
  );

  delete from public.jokgu_sets where match_id = v_match.id;
  for v_set in select * from jsonb_array_elements(p_payload->'sets')
  loop
    v_set_no := v_set_no + 1;
    v_s1 := (v_set->>'s1')::int;
    v_s2 := (v_set->>'s2')::int;
    if not public._jokgu_set_complete(
      v_s1, v_s2, v_settings.jokgu_points_per_set, v_settings.jokgu_deuce_cap
    ) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    if v_s1 > v_s2 then v_w1 := v_w1 + 1; else v_w2 := v_w2 + 1; end if;
    insert into public.jokgu_sets(match_id, set_no, side1, side2)
    values (v_match.id, v_set_no, v_s1, v_s2);
  end loop;

  if v_w1 < v_settings.jokgu_sets_to_win and v_w2 < v_settings.jokgu_sets_to_win then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  v_winner := case when v_w1 > v_w2 then 1 else 2 end;

  update public.match_participants
  set result = case when side = v_winner then 1 else 0 end
  where match_id = v_match.id;

  if nullif(p_payload->>'played_at', '') is not null then
    update public.matches
    set played_at = (p_payload->>'played_at')::timestamptz
    where id = v_match.id;
  end if;

  insert into public.audit_logs (club_id, actor_id, action, target, before, after)
  values (
    v_match.club_id,
    v_uid,
    'match.edit_confirmed',
    jsonb_build_object('match_id', v_match.id, 'reason', trim(p_reason)),
    v_before,
    jsonb_build_object(
      'sets', p_payload->'sets',
      'played_at', coalesce(p_payload->>'played_at', v_match.played_at::text)
    )
  );

  perform public.rebuild_ratings(v_match.club_id, 'elo');
end;
$$;

create or replace function public.void_match(
  p_match_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_match public.matches%rowtype;
  v_before jsonb;
begin
  if v_uid is null then
    raise exception 'UNAUTHORIZED' using errcode = 'P0001';
  end if;
  if p_match_id is null or nullif(trim(coalesce(p_reason, '')), '') is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select * into v_match from public.matches where id = p_match_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_match.status not in ('confirmed', 'pending', 'disputed') then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(v_match.club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  v_before := jsonb_build_object('status', v_match.status);

  update public.matches set status = 'void' where id = v_match.id;

  insert into public.audit_logs (club_id, actor_id, action, target, before, after)
  values (
    v_match.club_id,
    v_uid,
    'match.void',
    jsonb_build_object('match_id', v_match.id, 'reason', trim(p_reason)),
    v_before,
    jsonb_build_object('status', 'void')
  );

  if v_match.sport = 'jokgu' then
    perform public.rebuild_ratings(v_match.club_id, 'elo');
  end if;
end;
$$;

revoke all on function public.edit_confirmed_match(uuid, jsonb, text)
  from public, anon, authenticated;
revoke all on function public.void_match(uuid, text)
  from public, anon, authenticated;

grant execute on function public.edit_confirmed_match(uuid, jsonb, text) to authenticated;
grant execute on function public.void_match(uuid, text) to authenticated;

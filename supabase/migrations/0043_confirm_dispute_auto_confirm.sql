-- T-035: confirm_match · dispute_match · resolve_dispute · auto_confirm_matches
-- submit_jokgu_match: hours=0 → auto_confirm_at null, 확인 요청 푸시

-- ── auto_confirm_matches (cron / service_role) ─────────────
create or replace function public.auto_confirm_matches()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count int := 0;
begin
  with due as (
    select m.id
    from public.matches m
    join public.club_settings s on s.club_id = m.club_id
    where m.status = 'pending'
      and m.auto_confirm_at is not null
      and m.auto_confirm_at <= now()
      and s.auto_confirm_hours > 0
      -- TC-DB-RS-06: 명부(placeholder) 참가 경기는 자동 확정 제외
      and not exists (
        select 1
        from public.match_participants mp
        join public.profiles p on p.id = mp.user_id
        where mp.match_id = m.id
          and p.is_placeholder
      )
  ),
  upd as (
    update public.matches m
    set status = 'confirmed'
    from due
    where m.id = due.id
    returning m.id
  )
  select count(*)::int into v_count from upd;
  return coalesce(v_count, 0);
end;
$$;

revoke all on function public.auto_confirm_matches() from public, anon, authenticated;
grant execute on function public.auto_confirm_matches() to service_role;

do $cron$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    begin
      perform cron.unschedule(j.jobid)
      from cron.job j
      where j.jobname = 'auto-confirm-matches-every-15m';
    exception
      when others then
        null;
    end;
    perform cron.schedule(
      'auto-confirm-matches-every-15m',
      '*/15 * * * *',
      $job$select public.auto_confirm_matches()$job$
    );
  end if;
exception
  when others then
    null;
end;
$cron$;

-- ── confirm_match ──────────────────────────────────────────
create or replace function public.confirm_match(p_match_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_match public.matches%rowtype;
  v_my_side int;
  v_entered_side int;
  v_has_placeholder boolean;
  v_admin boolean;
begin
  if v_uid is null then
    raise exception 'UNAUTHORIZED' using errcode = 'P0001';
  end if;
  if p_match_id is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select * into v_match from public.matches where id = p_match_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_match.status is distinct from 'pending' then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;
  if not public.is_club_member(v_match.club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  v_admin := public.is_club_admin(v_match.club_id);

  select exists (
    select 1
    from public.match_participants mp
    join public.profiles p on p.id = mp.user_id
    where mp.match_id = p_match_id and p.is_placeholder
  ) into v_has_placeholder;

  if v_admin then
    null; -- 운영진은 항상 확정 가능 (명부 포함 경기 포함)
  else
    if v_has_placeholder then
      raise exception 'FORBIDDEN' using errcode = 'P0001';
    end if;
    select mp.side into v_my_side
    from public.match_participants mp
    where mp.match_id = p_match_id and mp.user_id = v_uid;
    if v_my_side is null then
      raise exception 'FORBIDDEN' using errcode = 'P0001';
    end if;
    if v_match.sport = 'jokgu' then
      select mp.side into v_entered_side
      from public.match_participants mp
      where mp.match_id = p_match_id and mp.user_id = v_match.entered_by;
      -- 입력자가 참가자가 아니면 상대팀(나 ≠ 입력자 측)만 허용: 입력자 측과 다른 side
      if v_entered_side is not null and v_my_side = v_entered_side then
        raise exception 'FORBIDDEN' using errcode = 'P0001';
      end if;
      if v_uid = v_match.entered_by then
        raise exception 'FORBIDDEN' using errcode = 'P0001';
      end if;
    else
      -- 골프 등: 입력자 본인 제외 참가자
      if v_uid = v_match.entered_by then
        raise exception 'FORBIDDEN' using errcode = 'P0001';
      end if;
    end if;
  end if;

  insert into public.match_confirmations (match_id, user_id, action, reason)
  values (p_match_id, v_uid, 'confirm', null)
  on conflict (match_id, user_id) do update
    set action = 'confirm', reason = null, created_at = now();

  update public.matches set status = 'confirmed' where id = p_match_id;

  return jsonb_build_object('status', 'confirmed');
end;
$$;

-- ── dispute_match ──────────────────────────────────────────
create or replace function public.dispute_match(p_match_id uuid, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_match public.matches%rowtype;
  v_dispute uuid;
  v_admin_uid uuid;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  if v_uid is null then
    raise exception 'UNAUTHORIZED' using errcode = 'P0001';
  end if;
  if p_match_id is null or v_reason is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select * into v_match from public.matches where id = p_match_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_match.status is distinct from 'pending' then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;
  if not public.is_club_member(v_match.club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from public.match_participants mp
    where mp.match_id = p_match_id and mp.user_id = v_uid
  ) and not public.is_club_admin(v_match.club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  insert into public.match_confirmations (match_id, user_id, action, reason)
  values (p_match_id, v_uid, 'dispute', v_reason)
  on conflict (match_id, user_id) do update
    set action = 'dispute', reason = excluded.reason, created_at = now();

  insert into public.match_disputes (match_id, opened_by, reason)
  values (p_match_id, v_uid, v_reason)
  returning id into v_dispute;

  update public.matches set status = 'disputed' where id = p_match_id;

  for v_admin_uid in
    select cm.user_id
    from public.club_members cm
    where cm.club_id = v_match.club_id
      and cm.status = 'active'
      and cm.role in ('owner', 'admin')
  loop
    perform public.enqueue_notification(
      v_admin_uid,
      v_match.club_id,
      'match.disputed',
      'push.match.disputed.title',
      'push.match.disputed.body',
      jsonb_build_object('match_id', p_match_id, 'dispute_id', v_dispute),
      '/match/' || p_match_id::text || '/dispute',
      'match.disputed:' || p_match_id::text
    );
  end loop;

  return v_dispute;
end;
$$;

-- ── resolve_dispute ────────────────────────────────────────
create or replace function public.resolve_dispute(
  p_dispute_id uuid,
  p_resolution text,
  p_corrected_payload jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_dispute public.match_disputes%rowtype;
  v_match public.matches%rowtype;
  v_resolution text := lower(trim(coalesce(p_resolution, '')));
  v_set jsonb;
  v_set_no int;
  v_s1 int;
  v_s2 int;
  v_w1 int := 0;
  v_w2 int := 0;
  v_winner int;
  v_settings public.club_settings%rowtype;
begin
  if v_uid is null then
    raise exception 'UNAUTHORIZED' using errcode = 'P0001';
  end if;
  if p_dispute_id is null or v_resolution not in ('upheld', 'corrected', 'voided') then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select * into v_dispute from public.match_disputes where id = p_dispute_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_dispute.resolved_at is not null then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;

  select * into v_match from public.matches where id = v_dispute.match_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_match.status is distinct from 'disputed' then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(v_match.club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  if v_resolution = 'corrected' then
    if p_corrected_payload is null or jsonb_typeof(p_corrected_payload->'sets') is distinct from 'array' then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    select * into v_settings from public.club_settings where club_id = v_match.club_id;
    delete from public.jokgu_sets where match_id = v_match.id;
    v_set_no := 0;
    for v_set in select * from jsonb_array_elements(p_corrected_payload->'sets')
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
  end if;

  update public.match_disputes
  set resolution = v_resolution,
      resolved_by = v_uid,
      resolved_at = now()
  where id = p_dispute_id;

  if v_resolution = 'voided' then
    update public.matches set status = 'void' where id = v_match.id;
    return jsonb_build_object('status', 'void');
  end if;

  update public.matches set status = 'confirmed' where id = v_match.id;
  return jsonb_build_object('status', 'confirmed');
end;
$$;

-- ── submit_jokgu_match: hours=0 · confirm_request 푸시 ─────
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
  v_entered_side int;
  v_notify uuid;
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
  else
    select mp.side into v_entered_side
    from public.match_participants mp
    where mp.match_id = v_match and mp.user_id = v_uid;

    for v_notify in
      select mp.user_id
      from public.match_participants mp
      join public.profiles p on p.id = mp.user_id
      where mp.match_id = v_match
        and mp.user_id is distinct from v_uid
        and not p.is_placeholder
        and (
          v_entered_side is null
          or mp.side is distinct from v_entered_side
        )
    loop
      perform public.enqueue_notification(
        v_notify,
        v_club,
        'match.confirm_request',
        'push.match.confirm_request.title',
        'push.match.confirm_request.body',
        jsonb_build_object('match_id', v_match),
        '/match/' || v_match::text,
        'match.confirm_request:' || v_match::text
      );
    end loop;
  end if;

  return v_match;
end;
$$;

revoke all on function public.confirm_match(uuid) from public, anon, authenticated;
revoke all on function public.dispute_match(uuid, text) from public, anon, authenticated;
revoke all on function public.resolve_dispute(uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public.submit_jokgu_match(jsonb) from public, anon, authenticated;

grant execute on function public.confirm_match(uuid) to authenticated;
grant execute on function public.dispute_match(uuid, text) to authenticated;
grant execute on function public.resolve_dispute(uuid, text, jsonb) to authenticated;
grant execute on function public.submit_jokgu_match(jsonb) to authenticated;

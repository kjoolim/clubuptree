-- T-022: 출석 확정·QR (XP는 T-050에서 award_xp 연동)

-- P7: no_shows는 운영진 또는 본인만 조회
drop policy if exists no_shows_select_member on public.no_shows;
create policy no_shows_select_admin_or_self on public.no_shows
  for select using (
    exists (
      select 1 from public.events e
      where e.id = event_id
        and (public.is_club_admin(e.club_id) or user_id = auth.uid())
    )
  );

create or replace function public.issue_attendance_qr(p_event_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_event public.events%rowtype;
  v_exp timestamptz;
  v_payload text;
  v_sig text;
  v_token text;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;

  select * into v_event from public.events where id = p_event_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(v_event.club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_event.qr_secret is null or length(v_event.qr_secret) = 0 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  v_exp := now() + interval '30 seconds';
  v_payload := p_event_id::text || '.' || floor(extract(epoch from v_exp))::bigint::text;
  v_sig := encode(hmac(v_payload, v_event.qr_secret, 'sha256'), 'hex');
  v_token := v_payload || '.' || v_sig;

  return jsonb_build_object(
    'token', v_token,
    'expires_at', v_exp
  );
end;
$$;

create or replace function public.check_in_qr(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_parts text[];
  v_event_id uuid;
  v_exp_epoch bigint;
  v_sig text;
  v_payload text;
  v_event public.events%rowtype;
  v_expect text;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if p_token is null or length(trim(p_token)) = 0 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  v_parts := string_to_array(p_token, '.');
  if array_length(v_parts, 1) <> 3 then
    raise exception 'QR_INVALID' using errcode = 'P0001';
  end if;

  begin
    v_event_id := v_parts[1]::uuid;
    v_exp_epoch := v_parts[2]::bigint;
  exception when others then
    raise exception 'QR_INVALID' using errcode = 'P0001';
  end;
  v_sig := v_parts[3];
  v_payload := v_parts[1] || '.' || v_parts[2];

  select * into v_event from public.events where id = v_event_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_member(v_event.club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  v_expect := encode(hmac(v_payload, coalesce(v_event.qr_secret, ''), 'sha256'), 'hex');
  if v_sig is distinct from v_expect then
    raise exception 'QR_INVALID' using errcode = 'P0001';
  end if;
  if to_timestamp(v_exp_epoch) < now() then
    raise exception 'QR_EXPIRED' using errcode = 'P0001';
  end if;

  insert into public.attendance (event_id, user_id, method, checked_by, checked_at)
  values (v_event_id, v_uid, 'qr', v_uid, now())
  on conflict (event_id, user_id) do update
  set method = excluded.method,
      checked_by = excluded.checked_by,
      checked_at = excluded.checked_at;

  -- award_xp('attend', …) — T-050
  return jsonb_build_object('ok', true);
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
  if not public.is_club_admin(v_event.club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  if p_user_ids is null then
    p_user_ids := array[]::uuid[];
  end if;

  foreach v_uid_row in array p_user_ids
  loop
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

  -- award_xp('attend', …) — T-050 (출석자별)
  return jsonb_build_object(
    'attended', v_attended,
    'no_shows', v_no_shows
  );
end;
$$;

grant execute on function public.issue_attendance_qr(uuid) to authenticated;
grant execute on function public.check_in_qr(text) to authenticated;
grant execute on function public.confirm_attendance(uuid, uuid[]) to authenticated;

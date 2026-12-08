-- T-014: accept_invite · approve_member · reject_member

create or replace function public.accept_invite(
  p_code text,
  p_display_name text default null,
  p_bylaw_version_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_invite public.invites%rowtype;
  v_settings public.club_settings%rowtype;
  v_member public.club_members%rowtype;
  v_status public.member_status;
  v_restored boolean := false;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;

  select * into v_invite from public.invites where code = upper(p_code) for update;
  if not found
     or v_invite.revoked_at is not null
     or (v_invite.expires_at is not null and v_invite.expires_at < now())
     or (v_invite.max_uses is not null and v_invite.used_count >= v_invite.max_uses)
  then
    raise exception 'INVITE_INVALID' using errcode = 'P0001';
  end if;

  select * into v_settings from public.club_settings where club_id = v_invite.club_id;
  if v_settings.operation_mode = 'roster' then
    raise exception 'INVITE_INVALID' using errcode = 'P0001';
  end if;
  if v_settings.require_real_name and (p_display_name is null or char_length(trim(p_display_name)) < 1) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if v_settings.require_bylaw_consent and p_bylaw_version_id is null then
    -- T-065 연결 자리: 지금은 필수 플래그만 검사
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select * into v_member
  from public.club_members
  where club_id = v_invite.club_id and user_id = v_uid;

  if found and v_member.status = 'active' then
    return jsonb_build_object('club_id', v_invite.club_id, 'status', 'active', 'restored', false);
  end if;
  if found and v_member.status = 'banned' and v_member.rejoin_blocked then
    raise exception 'REJOIN_BLOCKED' using errcode = 'P0001';
  end if;

  v_status := case when v_settings.join_mode = 'approval' then 'pending'::public.member_status
                   else 'active'::public.member_status end;

  if found then
    update public.club_members
    set status = v_status,
        role = case when role = 'owner' then role else 'member' end,
        display_name = coalesce(nullif(trim(p_display_name), ''), display_name),
        invited_via = v_invite.id,
        left_at = null,
        removed_by = null,
        removed_reason = null,
        joined_at = now()
    where club_id = v_invite.club_id and user_id = v_uid;
    v_restored := true;
  else
    insert into public.club_members (
      club_id, user_id, role, status, display_name, invited_via
    ) values (
      v_invite.club_id, v_uid, 'member', v_status,
      nullif(trim(p_display_name), ''), v_invite.id
    );
  end if;

  update public.invites set used_count = used_count + 1 where id = v_invite.id;

  return jsonb_build_object(
    'club_id', v_invite.club_id,
    'status', v_status,
    'restored', v_restored
  );
end;
$$;

create or replace function public.approve_member(p_club_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_club_admin(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  update public.club_members
  set status = 'active', joined_at = now()
  where club_id = p_club_id and user_id = p_user_id and status = 'pending';
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  -- 푸시 자리: notifications 테이블은 T-024
end;
$$;

create or replace function public.reject_member(p_club_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_club_admin(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  delete from public.club_members
  where club_id = p_club_id and user_id = p_user_id and status = 'pending';
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
end;
$$;

grant execute on function public.accept_invite(text, text, uuid) to authenticated;
grant execute on function public.approve_member(uuid, uuid) to authenticated;
grant execute on function public.reject_member(uuid, uuid) to authenticated;

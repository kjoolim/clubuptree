-- T-017: leave_club · remove_member · unblock_member · transfer_ownership

create or replace function public.leave_club(p_club_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_role public.club_role;
begin
  select role into v_role from public.club_members
  where club_id = p_club_id and user_id = v_uid and status = 'active';
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_role = 'owner' then
    raise exception 'OWNER_MUST_TRANSFER' using errcode = 'P0001';
  end if;
  update public.club_members
  set status = 'left', left_at = now()
  where club_id = p_club_id and user_id = v_uid;
end;
$$;

create or replace function public.remove_member(
  p_club_id uuid,
  p_user_id uuid,
  p_reason text,
  p_block_rejoin boolean default false
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_target public.club_role;
begin
  if not public.is_club_admin(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  select role into v_target from public.club_members
  where club_id = p_club_id and user_id = p_user_id and status = 'active';
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_target = 'owner' then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  update public.club_members
  set status = 'banned',
      left_at = now(),
      removed_by = v_uid,
      removed_reason = p_reason,
      rejoin_blocked = coalesce(p_block_rejoin, false)
  where club_id = p_club_id and user_id = p_user_id;
  insert into public.audit_logs (club_id, actor_id, action, target, after)
  values (
    p_club_id, v_uid, 'member.remove', p_user_id::text,
    jsonb_build_object('reason', p_reason, 'block_rejoin', p_block_rejoin)
  );
  -- 본인 알림: 중립 문구 자리 (T-024 notifications)
end;
$$;

create or replace function public.unblock_member(p_club_id uuid, p_user_id uuid)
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
  set rejoin_blocked = false
  where club_id = p_club_id and user_id = p_user_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
end;
$$;

create or replace function public.transfer_ownership(p_club_id uuid, p_new_owner uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if not exists (
    select 1 from public.club_members
    where club_id = p_club_id and user_id = v_uid and status = 'active' and role = 'owner'
  ) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from public.club_members
    where club_id = p_club_id and user_id = p_new_owner and status = 'active'
  ) then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;

  update public.club_members set role = 'admin'
  where club_id = p_club_id and user_id = v_uid;
  update public.club_members set role = 'owner'
  where club_id = p_club_id and user_id = p_new_owner;

  insert into public.audit_logs (club_id, actor_id, action, target, after)
  values (p_club_id, v_uid, 'owner.transfer', p_new_owner::text, jsonb_build_object('from', v_uid, 'to', p_new_owner));
end;
$$;

grant execute on function public.leave_club(uuid) to authenticated;
grant execute on function public.remove_member(uuid, uuid, text, boolean) to authenticated;
grant execute on function public.unblock_member(uuid, uuid) to authenticated;
grant execute on function public.transfer_ownership(uuid, uuid) to authenticated;

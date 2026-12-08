-- T-016: set_display_name

create or replace function public.set_display_name(
  p_club_id uuid,
  p_user_id uuid,
  p_display_name text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_name text := nullif(trim(p_display_name), '');
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if v_name is null or char_length(v_name) > 20 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if v_uid <> p_user_id and not public.is_club_admin(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if not public.is_club_member(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  update public.club_members
  set display_name = v_name
  where club_id = p_club_id and user_id = p_user_id and status = 'active';
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
end;
$$;

grant execute on function public.set_display_name(uuid, uuid, text) to authenticated;

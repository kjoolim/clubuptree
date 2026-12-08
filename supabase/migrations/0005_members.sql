-- T-015: 클럽 목록·회원 목록·역할 변경(Owner만)

create or replace function public.list_my_clubs()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(row_to_json(x)::jsonb order by x.name), '[]'::jsonb)
  from (
    select c.id, c.name, c.sport, c.emblem_path, m.role, m.level, m.display_name
    from public.club_members m
    join public.clubs c on c.id = m.club_id
    where m.user_id = auth.uid() and m.status = 'active'
  ) x;
$$;

create or replace function public.list_club_members(p_club_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_club_member(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  return coalesce(
    (
      select jsonb_agg(row_to_json(x)::jsonb order by x.role, x.name)
      from (
        select
          m.user_id,
          m.role,
          m.level,
          m.is_facilitator,
          coalesce(m.display_name, p.nickname) as name,
          p.avatar_path
        from public.club_members m
        join public.profiles p on p.id = m.user_id
        where m.club_id = p_club_id and m.status = 'active'
      ) x
    ),
    '[]'::jsonb
  );
end;
$$;

create or replace function public.set_member_role(
  p_club_id uuid,
  p_user_id uuid,
  p_role public.club_role
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_my_role public.club_role;
begin
  select role into v_my_role
  from public.club_members
  where club_id = p_club_id and user_id = v_uid and status = 'active';
  if v_my_role is distinct from 'owner' then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if p_role = 'owner' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001'; -- use transfer_ownership
  end if;
  update public.club_members
  set role = p_role
  where club_id = p_club_id and user_id = p_user_id and status = 'active' and role <> 'owner';
  if not found then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  insert into public.audit_logs (club_id, actor_id, action, target, after)
  values (p_club_id, v_uid, 'role.change', p_user_id::text, jsonb_build_object('role', p_role));
end;
$$;

grant execute on function public.list_my_clubs() to authenticated;
grant execute on function public.list_club_members(uuid) to authenticated;
grant execute on function public.set_member_role(uuid, uuid, public.club_role) to authenticated;

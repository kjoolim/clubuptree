-- list_club_members: 활성 회원 전체에 profiles.is_placeholder를 붙인다.
-- 일반 회원도 명부(앱 미가입) 배지를 그릴 수 있게 한다. list_roster_members는 운영진 전용이라 대체하지 않는다.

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
          p.avatar_path,
          m.match_chair,
          coalesce(p.is_placeholder, false) as is_placeholder
        from public.club_members m
        join public.profiles p on p.id = m.user_id
        where m.club_id = p_club_id and m.status = 'active'
      ) x
    ),
    '[]'::jsonb
  );
end;
$$;

revoke all on function public.list_club_members(uuid) from public, anon, authenticated;
grant execute on function public.list_club_members(uuid) to authenticated;

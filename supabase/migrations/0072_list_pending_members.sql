-- T-014a: 운영진이 가입 대기(pending) 회원 이름·메시지를 목록으로 본다
-- profiles RLS는 본인만 읽혀서, 대기 회원 닉네임은 security definer RPC로만 노출한다

create or replace function public.list_pending_members(p_club_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  return coalesce(
    (
      select jsonb_agg(row_to_json(x)::jsonb order by x.requested_at)
      from (
        select
          m.user_id,
          coalesce(m.display_name, p.nickname) as name,
          m.display_name,
          m.join_message,
          m.joined_at as requested_at
        from public.club_members m
        join public.profiles p on p.id = m.user_id
        where m.club_id = p_club_id and m.status = 'pending'
      ) x
    ),
    '[]'::jsonb
  );
end;
$$;

revoke all on function public.list_pending_members(uuid) from public, anon, authenticated;
grant execute on function public.list_pending_members(uuid) to authenticated;

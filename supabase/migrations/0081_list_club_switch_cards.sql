-- SCR-005a: 클럽 선택/전환 카드를 한 번에 불러온다
-- (이름·종목·역할·다음 일정·미응답 일정 수·운영진 가입 신청 수)

create or replace function public.list_club_switch_cards()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;

  return coalesce(
    (
      select jsonb_agg(row_to_json(x)::jsonb order by x.name)
      from (
        select
          c.id,
          c.name,
          c.sport,
          c.emblem_path,
          m.role,
          m.level,
          m.display_name,
          (
            select jsonb_build_object(
              'title', e.title,
              'starts_at', e.starts_at,
              'place_name', e.place_name
            )
            from public.events e
            where e.club_id = c.id
              and e.cancelled_at is null
              and coalesce(e.ends_at, e.starts_at) >= now()
            order by e.starts_at
            limit 1
          ) as next_event,
          (
            select count(*)::int
            from public.events e
            where e.club_id = c.id
              and e.cancelled_at is null
              and coalesce(e.ends_at, e.starts_at) >= now()
              and not exists (
                select 1
                from public.event_rsvps r
                where r.event_id = e.id and r.user_id = v_uid
              )
          ) as unanswered_event_count,
          case
            when m.role in ('owner', 'admin') then (
              select count(*)::int
              from public.club_members p
              where p.club_id = c.id and p.status = 'pending'
            )
            else 0
          end as pending_join_count
        from public.club_members m
        join public.clubs c on c.id = m.club_id
        where m.user_id = v_uid and m.status = 'active'
      ) x
    ),
    '[]'::jsonb
  );
end;
$$;

revoke all on function public.list_club_switch_cards() from public, anon, authenticated;
grant execute on function public.list_club_switch_cards() to authenticated;

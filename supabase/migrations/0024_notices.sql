-- T-023: 공지 작성·고정·읽음 (푸시 notice.created 는 T-024)

create or replace function public.upsert_notice(p_notice jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid := nullif(p_notice->>'id', '')::uuid;
  v_club uuid := nullif(p_notice->>'club_id', '')::uuid;
  v_title text := nullif(trim(coalesce(p_notice->>'title', '')), '');
  v_body text := coalesce(p_notice->>'body', '');
  v_pinned boolean := coalesce((p_notice->>'pinned')::boolean, false);
  v_pinned_count int;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if v_club is null or v_title is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(v_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  if v_pinned then
    select count(*)::int into v_pinned_count
    from public.notices
    where club_id = v_club and pinned and (v_id is null or id <> v_id);
    if v_pinned_count >= 3 then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end if;

  if v_id is null then
    insert into public.notices (club_id, title, body, pinned, created_by)
    values (v_club, v_title, v_body, v_pinned, v_uid)
    returning id into v_id;
  else
    update public.notices n
    set title = v_title,
        body = v_body,
        pinned = v_pinned
    where n.id = v_id and n.club_id = v_club;
    if not found then
      raise exception 'NOT_FOUND' using errcode = 'P0001';
    end if;
  end if;

  -- notice.created 푸시 — T-024
  return v_id;
end;
$$;

create or replace function public.list_club_notices(p_club_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if not public.is_club_member(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  return coalesce((
    select jsonb_agg(to_jsonb(x) order by x.pinned desc, x.created_at desc)
    from (
      select
        n.id,
        n.club_id,
        n.title,
        n.body,
        n.pinned,
        n.created_at,
        n.updated_at,
        (select count(*)::int from public.notice_reads r where r.notice_id = n.id) as read_count,
        exists (
          select 1 from public.notice_reads r
          where r.notice_id = n.id and r.user_id = v_uid
        ) as read_by_me
      from public.notices n
      where n.club_id = p_club_id
    ) x
  ), '[]'::jsonb);
end;
$$;

create or replace function public.list_pinned_notices(p_club_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if not public.is_club_member(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  return coalesce((
    select jsonb_agg(to_jsonb(x) order by x.created_at desc)
    from (
      select
        n.id,
        n.title,
        n.pinned,
        n.created_at,
        (select count(*)::int from public.notice_reads r where r.notice_id = n.id) as read_count
      from public.notices n
      where n.club_id = p_club_id and n.pinned
      order by n.created_at desc
      limit 3
    ) x
  ), '[]'::jsonb);
end;
$$;

create or replace function public.get_notice_detail(p_notice_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_club uuid;
  v_row jsonb;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;

  select club_id into v_club from public.notices where id = p_notice_id;
  if v_club is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_member(v_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  select jsonb_build_object(
    'id', n.id,
    'club_id', n.club_id,
    'title', n.title,
    'body', n.body,
    'pinned', n.pinned,
    'created_at', n.created_at,
    'updated_at', n.updated_at,
    'read_count', (select count(*)::int from public.notice_reads r where r.notice_id = n.id),
    'read_by_me', exists (
      select 1 from public.notice_reads r where r.notice_id = n.id and r.user_id = v_uid
    )
  )
  into v_row
  from public.notices n
  where n.id = p_notice_id;

  return v_row;
end;
$$;

create or replace function public.mark_notice_read(p_notice_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_club uuid;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;

  select club_id into v_club from public.notices where id = p_notice_id;
  if v_club is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_member(v_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  insert into public.notice_reads (notice_id, user_id, read_at)
  values (p_notice_id, v_uid, now())
  on conflict (notice_id, user_id) do nothing;

  return jsonb_build_object('ok', true);
end;
$$;

grant execute on function public.upsert_notice(jsonb) to authenticated;
grant execute on function public.list_club_notices(uuid) to authenticated;
grant execute on function public.list_pinned_notices(uuid) to authenticated;
grant execute on function public.get_notice_detail(uuid) to authenticated;
grant execute on function public.mark_notice_read(uuid) to authenticated;

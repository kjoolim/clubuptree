-- T-120: 운영진 임기·직책 (FR-A23·A25, SCR-433·433a, 04_DATA_MODEL §6-2, 05_API 2.9)
-- 테이블(club_terms·club_titles·term_officers)과 회원 읽기 RLS(P12)는 0002에 있다. 쓰기는 이 RPC만.
-- · 직책 삭제 = 보관(archived_at). 회장 직책(is_owner)은 보관·권한 변경 불가.
-- · term_officers.title은 지정 시점 직책 이름 스냅샷이라 마감된 임기에는 이름 변경·보관과 무관하게 남는다.
--   (지금·다음 임기 명단은 직책 이름을 바꾸면 따라간다)
-- · term_officers.role은 그 임기에 줄 앱 권한 기록이다. 실제 권한(club_members.role)은 인수인계(T-122) 때 옮긴다.
-- · 마감(closed)된 임기는 어떤 RPC로도 바뀌지 않는다(FR-A25).

create or replace function public.upsert_club_title(p_club_id uuid, p_title jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid := nullif(p_title->>'id', '')::uuid;
  v_name text := nullif(trim(p_title->>'name'), '');
  v_role text := coalesce(nullif(p_title->>'role', ''), 'admin');
  v_sort int := nullif(p_title->>'sort_order', '')::int;
  v_existing public.club_titles;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if v_id is not null then
    select * into v_existing from public.club_titles where id = v_id and club_id = p_club_id;
    if not found then
      raise exception 'NOT_FOUND' using errcode = 'P0001';
    end if;
  end if;
  if not public.is_club_admin(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_existing.archived_at is not null then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;
  if coalesce(v_existing.is_owner, false) then
    v_role := 'owner';
  elsif v_role not in ('admin', 'member') then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if v_name is null or char_length(v_name) > 20 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.club_titles
    where club_id = p_club_id and archived_at is null and name = v_name
      and id is distinct from v_id
  ) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  if v_id is null then
    insert into public.club_titles (club_id, name, role, is_owner, sort_order)
    values (
      p_club_id, v_name, v_role::public.club_role, false,
      coalesce(v_sort, (select coalesce(max(sort_order) + 1, 0) from public.club_titles where club_id = p_club_id))
    )
    returning id into v_id;
  else
    update public.club_titles
    set name = v_name,
        role = v_role::public.club_role,
        sort_order = coalesce(v_sort, sort_order)
    where id = v_id;
    -- 지금·다음 임기 명단은 새 이름을 따르고, 마감된 임기는 그때 이름 그대로 둔다
    update public.term_officers o
    set title = v_name, role = v_role::public.club_role
    from public.club_terms t
    where t.id = o.term_id and t.status <> 'closed' and o.title_id = v_id;
  end if;

  insert into public.audit_logs (club_id, actor_id, action, target, before, after)
  values (
    p_club_id, auth.uid(), 'title.upsert', v_id::text,
    case when v_existing.id is null then null
      else jsonb_build_object('name', v_existing.name, 'role', v_existing.role) end,
    jsonb_build_object('name', v_name, 'role', v_role)
  );
  return v_id;
end;
$$;

revoke all on function public.upsert_club_title(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.upsert_club_title(uuid, jsonb) to authenticated;

-- p_title_ids = 보관하지 않은 직책 전부(순서대로)
create or replace function public.reorder_club_titles(p_club_id uuid, p_title_ids uuid[])
returns void
language plpgsql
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
  if p_title_ids is null
     or cardinality(p_title_ids) <> (select count(distinct x) from unnest(p_title_ids) as x)
     or (select array_agg(id order by id) from public.club_titles
         where club_id = p_club_id and archived_at is null)
        is distinct from (select array_agg(x order by x) from unnest(p_title_ids) as x) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  update public.club_titles t
  set sort_order = o.ord - 1
  from unnest(p_title_ids) with ordinality as o(id, ord)
  where t.id = o.id;
end;
$$;

revoke all on function public.reorder_club_titles(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.reorder_club_titles(uuid, uuid[]) to authenticated;

create or replace function public.archive_club_title(p_title_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_title public.club_titles;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  select * into v_title from public.club_titles where id = p_title_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(v_title.club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_title.is_owner or v_title.archived_at is not null then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;
  -- 지금 임기에 이 직책을 맡은 사람이 있으면 먼저 다른 직책으로 바꿔야 한다
  if exists (
    select 1 from public.term_officers o
    join public.club_terms t on t.id = o.term_id
    where o.title_id = p_title_id and t.status = 'active'
  ) then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;

  update public.club_titles set archived_at = now() where id = p_title_id;

  insert into public.audit_logs (club_id, actor_id, action, target, before)
  values (v_title.club_id, auth.uid(), 'title.archive', p_title_id::text,
    jsonb_build_object('name', v_title.name, 'role', v_title.role));
end;
$$;

revoke all on function public.archive_club_title(uuid) from public, anon, authenticated;
grant execute on function public.archive_club_title(uuid) to authenticated;

-- 지금 임기가 없으면 지금 임기(active)로, 있으면 다음 임기(planned)로 만든다
create or replace function public.create_term(
  p_club_id uuid,
  p_name text,
  p_starts_on date,
  p_ends_on date default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text := nullif(trim(p_name), '');
  v_id uuid;
  v_status text;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_name is null or char_length(v_name) > 30 or p_starts_on is null
     or (p_ends_on is not null and p_ends_on < p_starts_on) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  perform 1 from public.clubs where id = p_club_id for update;
  v_status := case
    when exists (select 1 from public.club_terms where club_id = p_club_id and status = 'active')
      then 'planned'
    else 'active'
  end;
  insert into public.club_terms (club_id, name, starts_on, ends_on, status)
  values (p_club_id, v_name, p_starts_on, p_ends_on, v_status)
  returning id into v_id;

  insert into public.audit_logs (club_id, actor_id, action, target, after)
  values (p_club_id, auth.uid(), 'term.create', v_id::text,
    jsonb_build_object('name', v_name, 'starts_on', p_starts_on, 'ends_on', p_ends_on, 'status', v_status));
  return v_id;
end;
$$;

revoke all on function public.create_term(uuid, text, date, date) from public, anon, authenticated;
grant execute on function public.create_term(uuid, text, date, date) to authenticated;

-- p_patch: name, starts_on, ends_on (빈 문자열 ends_on = 종료일 없음). 상태는 바꾸지 않는다(인수인계 T-122)
create or replace function public.update_term(p_term_id uuid, p_patch jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_term public.club_terms;
  v_name text;
  v_starts date;
  v_ends date;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  select * into v_term from public.club_terms where id = p_term_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(v_term.club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_term.status = 'closed' then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;

  v_name := case when p_patch ? 'name' then nullif(trim(p_patch->>'name'), '') else v_term.name end;
  v_starts := case when p_patch ? 'starts_on' then nullif(p_patch->>'starts_on', '')::date else v_term.starts_on end;
  v_ends := case when p_patch ? 'ends_on' then nullif(p_patch->>'ends_on', '')::date else v_term.ends_on end;
  if v_name is null or char_length(v_name) > 30 or v_starts is null
     or (v_ends is not null and v_ends < v_starts) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  update public.club_terms
  set name = v_name, starts_on = v_starts, ends_on = v_ends
  where id = p_term_id;

  insert into public.audit_logs (club_id, actor_id, action, target, before, after)
  values (v_term.club_id, auth.uid(), 'term.update', p_term_id::text,
    jsonb_build_object('name', v_term.name, 'starts_on', v_term.starts_on, 'ends_on', v_term.ends_on),
    jsonb_build_object('name', v_name, 'starts_on', v_starts, 'ends_on', v_ends));
end;
$$;

revoke all on function public.update_term(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.update_term(uuid, jsonb) to authenticated;

-- p_officers: [{user_id, title_id}] 전체 교체. 직책 이름·권한은 지금 값으로 스냅샷.
-- 회장 직책은 임기당 1명(지금 임기는 정확히 1명), 보관한 직책은 새로 지정할 수 없다.
create or replace function public.set_term_officers(p_term_id uuid, p_officers jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_term public.club_terms;
  v_rows int;
  v_distinct int;
  v_owner_rows int;
  v_valid int;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  select * into v_term from public.club_terms where id = p_term_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(v_term.club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_term.status = 'closed' then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;
  if p_officers is null or jsonb_typeof(p_officers) <> 'array' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  begin
    select count(*), count(distinct i.user_id), count(ti.id) filter (where m.user_id is not null),
           count(*) filter (where ti.is_owner)
    into v_rows, v_distinct, v_valid, v_owner_rows
    from jsonb_to_recordset(p_officers) as i(user_id uuid, title_id uuid)
    left join public.club_titles ti
      on ti.id = i.title_id and ti.club_id = v_term.club_id and ti.archived_at is null
    left join public.club_members m
      on m.user_id = i.user_id and m.club_id = v_term.club_id and m.status = 'active';
  exception when invalid_text_representation then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end;

  if v_valid <> v_rows
     or v_distinct <> v_rows
     or v_owner_rows > 1
     or (v_term.status = 'active' and v_owner_rows <> 1) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  -- 지금 임기의 회장 = 앱 Owner. 다음 임기 회장은 미리 적어 두고 Owner 넘기기는 인수인계(T-122)에서
  if v_term.status = 'active' and not exists (
    select 1
    from jsonb_to_recordset(p_officers) as i(user_id uuid, title_id uuid)
    join public.club_titles ti on ti.id = i.title_id and ti.is_owner
    join public.club_members m
      on m.user_id = i.user_id and m.club_id = v_term.club_id
     and m.status = 'active' and m.role = 'owner'
  ) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  delete from public.term_officers where term_id = p_term_id;
  insert into public.term_officers (term_id, user_id, title_id, title, role)
  select p_term_id, i.user_id, ti.id, ti.name, ti.role
  from jsonb_to_recordset(p_officers) as i(user_id uuid, title_id uuid)
  join public.club_titles ti on ti.id = i.title_id;

  insert into public.audit_logs (club_id, actor_id, action, target, after)
  values (v_term.club_id, auth.uid(), 'term.officers', p_term_id::text,
    jsonb_build_object('officers', p_officers));
end;
$$;

revoke all on function public.set_term_officers(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.set_term_officers(uuid, jsonb) to authenticated;

-- SCR-433 임기 요약. 기간 = starts_on ~ ends_on(없으면 끝 없음), 한국 날짜 기준.
-- 회원 누구나(현재 권한 기준, FR-A25). 회비 합계는 운영진만, 찬조 합계는 운영진 전부·회원은 공개분만.
create or replace function public.get_term_summary(p_club_id uuid, p_term_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_term public.club_terms;
  v_admin boolean;
  v_from timestamptz;
  v_to timestamptz;
  v_result jsonb;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if not public.is_club_member(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  select * into v_term from public.club_terms where id = p_term_id and club_id = p_club_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  v_admin := public.is_club_admin(p_club_id);
  v_from := v_term.starts_on::timestamp at time zone 'Asia/Seoul';
  v_to := case when v_term.ends_on is null then 'infinity'::timestamptz
    else (v_term.ends_on + 1)::timestamp at time zone 'Asia/Seoul' end;

  v_result := jsonb_build_object(
    'term', jsonb_build_object(
      'id', v_term.id, 'name', v_term.name, 'starts_on', v_term.starts_on,
      'ends_on', v_term.ends_on, 'status', v_term.status
    ),
    'officers', coalesce((
      select jsonb_agg(jsonb_build_object(
        'user_id', o.user_id,
        'name', coalesce(nullif(trim(m.display_name), ''), p.nickname),
        'title', o.title,
        'title_id', o.title_id,
        'role', o.role
      ) order by (o.role = 'owner') desc, ti.sort_order nulls last, o.title, p.nickname)
      from public.term_officers o
      join public.profiles p on p.id = o.user_id
      left join public.club_members m on m.club_id = p_club_id and m.user_id = o.user_id
      left join public.club_titles ti on ti.id = o.title_id
      where o.term_id = p_term_id
    ), '[]'::jsonb),
    'matches', (
      select count(*) from public.matches
      where club_id = p_club_id and status = 'confirmed'
        and played_at >= v_from and played_at < v_to
    ),
    'events', (
      select count(*) from public.events
      where club_id = p_club_id and cancelled_at is null
        and starts_at >= v_from and starts_at < v_to
    ),
    'tournaments', (
      select count(*) from public.events
      where club_id = p_club_id and cancelled_at is null and kind = 'tournament'
        and starts_at >= v_from and starts_at < v_to
    ),
    'awards', coalesce((
      select jsonb_agg(jsonb_build_object(
        'award', at.name,
        'user_id', g.user_id,
        'name', coalesce(nullif(trim(m.display_name), ''), p.nickname),
        'granted_at', g.granted_at
      ) order by g.granted_at desc, at.priority)
      from public.award_grants g
      join public.award_types at on at.id = g.award_type_id
      join public.profiles p on p.id = g.user_id
      left join public.club_members m on m.club_id = p_club_id and m.user_id = g.user_id
      where g.club_id = p_club_id and g.status = 'granted'
        and g.granted_at >= v_from and g.granted_at < v_to
    ), '[]'::jsonb),
    'sponsorship_total', (
      select coalesce(sum(amount), 0) from public.sponsorships
      where club_id = p_club_id and kind = 'cash'
        and (v_admin or visibility = 'members')
        and received_on >= v_term.starts_on
        and (v_term.ends_on is null or received_on <= v_term.ends_on)
    )
  );

  if v_admin then
    v_result := v_result || jsonb_build_object('dues_total', (
      select coalesce(sum(i.amount), 0)
      from public.dues_payments dp
      join public.dues_items i on i.id = dp.item_id
      where i.club_id = p_club_id and dp.paid
        and dp.paid_at >= v_from and dp.paid_at < v_to
    ));
  end if;
  return v_result;
end;
$$;

revoke all on function public.get_term_summary(uuid, uuid) from public, anon, authenticated;
grant execute on function public.get_term_summary(uuid, uuid) to authenticated;

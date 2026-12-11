-- T-019a: 명부 회원 목록·계정 연결 미리보기 (SCR-431·432, FR-A22)
-- list_roster_members: 운영진이 명부(자리) 회원 행을 보고 링크를 발급한다
-- preview_roster_claim: 연결 링크로 들어온 사람이 확인 전에 이름·클럽을 본다(anon 가능)

create or replace function public.list_roster_members(p_club_id uuid)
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
      select jsonb_agg(row_to_json(x)::jsonb order by x.name)
      from (
        select
          m.user_id,
          coalesce(m.display_name, p.nickname) as name,
          mp.birth_year,
          mp.gender,
          mp.joined_year
        from public.club_members m
        join public.profiles p on p.id = m.user_id
        left join public.member_private mp
          on mp.club_id = m.club_id and mp.user_id = m.user_id
        where m.club_id = p_club_id
          and m.status = 'active'
          and p.is_placeholder
          and p.merged_into is null
          and p.deleted_at is null
      ) x
    ),
    '[]'::jsonb
  );
end;
$$;

create or replace function public.preview_roster_claim(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_hash text;
  v_link public.roster_links%rowtype;
  v_name text;
  v_club text;
begin
  if p_token is null or length(trim(p_token)) = 0 then
    raise exception 'ROSTER_CLAIM_INVALID' using errcode = 'P0001';
  end if;

  v_hash := encode(extensions.digest(p_token, 'sha256'), 'hex');
  select * into v_link from public.roster_links where token_hash = v_hash;
  if not found
     or v_link.claimed_at is not null
     or v_link.expires_at < now() then
    raise exception 'ROSTER_CLAIM_INVALID' using errcode = 'P0001';
  end if;

  select coalesce(m.display_name, p.nickname)
  into v_name
  from public.profiles p
  left join public.club_members m
    on m.user_id = p.id and m.club_id = v_link.club_id
  where p.id = v_link.placeholder_id;

  select c.name into v_club from public.clubs c where c.id = v_link.club_id;

  if v_name is null or v_club is null then
    raise exception 'ROSTER_CLAIM_INVALID' using errcode = 'P0001';
  end if;

  return jsonb_build_object(
    'club_id', v_link.club_id,
    'club_name', v_club,
    'member_name', v_name,
    'expires_at', v_link.expires_at
  );
end;
$$;

-- 명부 회원이 그 클럽 활성 회원인지도 검사 (발급 UI 오용 방지)
create or replace function public.create_roster_link(
  p_club_id uuid,
  p_user_id uuid,
  p_expires_in_days int default 14
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_token text := encode(extensions.gen_random_bytes(24), 'hex');
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if not exists (
    select 1
    from public.club_members m
    join public.profiles p on p.id = m.user_id
    where m.club_id = p_club_id
      and m.user_id = p_user_id
      and m.status = 'active'
      and p.is_placeholder
      and p.merged_into is null
      and p.deleted_at is null
  ) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  insert into public.roster_links (club_id, placeholder_id, token_hash, expires_at, created_by)
  values (
    p_club_id,
    p_user_id,
    encode(extensions.digest(v_token, 'sha256'), 'hex'),
    now() + make_interval(days => greatest(p_expires_in_days, 1)),
    v_uid
  )
  returning id into v_id;

  return jsonb_build_object('id', v_id, 'url', '/roster/claim/' || v_token);
end;
$$;

revoke all on function public.list_roster_members(uuid) from public, anon, authenticated;
grant execute on function public.list_roster_members(uuid) to authenticated;

revoke all on function public.preview_roster_claim(text) from public, anon, authenticated;
grant execute on function public.preview_roster_claim(text) to anon, authenticated;

revoke all on function public.create_roster_link(uuid, uuid, int) from public, anon, authenticated;
grant execute on function public.create_roster_link(uuid, uuid, int) to authenticated;

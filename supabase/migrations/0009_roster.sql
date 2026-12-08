-- T-019: 명부 회원·계정 연결 (FR-A21·A22). merge_member_references + RLS P11

alter table public.profiles
  add column if not exists is_placeholder boolean not null default false,
  add column if not exists placeholder_club_id uuid references public.clubs on delete set null,
  add column if not exists merged_into uuid references public.profiles;

create table public.roster_links (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs on delete cascade,
  placeholder_id uuid not null references public.profiles,
  token_hash text not null unique,
  expires_at timestamptz not null,
  created_by uuid not null references public.profiles,
  claimed_by uuid references public.profiles,
  claimed_at timestamptz
);

create table public.member_private (
  club_id uuid references public.clubs on delete cascade,
  user_id uuid references public.profiles on delete cascade,
  birth_year smallint check (birth_year between 1900 and 2100),
  gender text check (gender in ('male', 'female', 'other')),
  joined_year smallint,
  tags text[] not null default '{}',
  memo text,
  updated_by uuid references public.profiles,
  updated_at timestamptz not null default now(),
  primary key (club_id, user_id)
);

alter table public.roster_links enable row level security;
alter table public.member_private enable row level security;

-- P11
create policy roster_links_admin_all on public.roster_links
  for all using (public.is_club_admin(club_id))
  with check (public.is_club_admin(club_id));

create policy member_private_select on public.member_private
  for select using (
    public.is_club_admin(club_id) or user_id = auth.uid()
  );
create policy member_private_write_admin on public.member_private
  for all using (public.is_club_admin(club_id))
  with check (public.is_club_admin(club_id));

-- 병합 대상 목록 (스키마 검사 기준). 새 user_id 열 추가 마이그레이션은 여기도 갱신.
create or replace function public.merge_member_reference_targets()
returns table(table_name text, column_name text)
language sql
immutable
as $$
  values
    ('club_members', 'user_id'),
    ('club_members', 'removed_by'),
    ('invites', 'created_by'),
    ('term_officers', 'user_id'),
    ('home_layouts', 'published_by'),
    ('audit_logs', 'actor_id'),
    ('clubs', 'created_by'),
    ('club_settings', 'payer_user_id'),
    ('roster_links', 'placeholder_id'),
    ('roster_links', 'created_by'),
    ('roster_links', 'claimed_by'),
    ('member_private', 'user_id'),
    ('member_private', 'updated_by'),
    ('profiles', 'merged_into')
$$;

create or replace function public.merge_member_references(
  p_from uuid,
  p_to uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
begin
  if p_from is null or p_to is null or p_from = p_to then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  -- 대상 목록만 처리. 복합키 충돌 테이블만 특별 처리, 나머지는 동적 UPDATE.
  for r in select * from public.merge_member_reference_targets() loop
    if r.table_name = 'club_members' and r.column_name = 'user_id' then
      update public.club_members f
      set user_id = p_to
      where f.user_id = p_from
        and not exists (
          select 1 from public.club_members t
          where t.club_id = f.club_id and t.user_id = p_to
        );
      delete from public.club_members where user_id = p_from;
    elsif r.table_name = 'term_officers' and r.column_name = 'user_id' then
      update public.term_officers f
      set user_id = p_to
      where f.user_id = p_from
        and not exists (
          select 1 from public.term_officers t
          where t.term_id = f.term_id and t.user_id = p_to
        );
      delete from public.term_officers where user_id = p_from;
    elsif r.table_name = 'member_private' and r.column_name = 'user_id' then
      update public.member_private f
      set user_id = p_to
      where f.user_id = p_from
        and not exists (
          select 1 from public.member_private t
          where t.club_id = f.club_id and t.user_id = p_to
        );
      delete from public.member_private where user_id = p_from;
    elsif r.table_name = 'profiles' and r.column_name = 'merged_into' then
      update public.profiles set merged_into = p_to where merged_into = p_from;
    else
      execute format(
        'update public.%I set %I = $1 where %I = $2',
        r.table_name, r.column_name, r.column_name
      ) using p_to, p_from;
    end if;
  end loop;

  update public.profiles
  set merged_into = p_to,
      is_placeholder = false,
      deleted_at = coalesce(deleted_at, now())
  where id = p_from;
end;
$$;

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
  if not public.is_club_admin(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from public.profiles where id = p_user_id and is_placeholder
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

create or replace function public.claim_roster_member(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_hash text := encode(extensions.digest(p_token, 'sha256'), 'hex');
  v_link public.roster_links%rowtype;
  v_self public.club_members%rowtype;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  select * into v_link from public.roster_links
  where token_hash = v_hash for update;
  if not found or v_link.claimed_at is not null or v_link.expires_at < now() then
    raise exception 'ROSTER_CLAIM_INVALID' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.profiles where id = v_uid and is_placeholder
  ) then
    raise exception 'ROSTER_CLAIM_INVALID' using errcode = 'P0001';
  end if;

  select * into v_self
  from public.club_members
  where club_id = v_link.club_id and user_id = v_uid;

  if found then
    if v_self.status = 'active' then
      raise exception 'ROSTER_CLAIM_INVALID' using errcode = 'P0001';
    end if;
    if v_self.rejoin_blocked then
      raise exception 'REJOIN_BLOCKED' using errcode = 'P0001';
    end if;
    -- 비활성 행을 지워 명부 행(역할·표시 이름)이 merge 후 살아남게 한다
    delete from public.club_members
    where club_id = v_link.club_id and user_id = v_uid;
  end if;

  perform public.merge_member_references(v_link.placeholder_id, v_uid);

  update public.club_members
  set status = 'active', left_at = null, removed_by = null, removed_reason = null, rejoin_blocked = false
  where club_id = v_link.club_id and user_id = v_uid;

  update public.roster_links
  set claimed_by = v_uid, claimed_at = now()
  where id = v_link.id;

  return jsonb_build_object('club_id', v_link.club_id, 'merged', true);
end;
$$;

create or replace function public.update_member_private(
  p_club_id uuid,
  p_user_id uuid,
  p_patch jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_club_admin(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  insert into public.member_private as mp (club_id, user_id, birth_year, gender, joined_year, tags, memo, updated_by, updated_at)
  values (
    p_club_id,
    p_user_id,
    (p_patch->>'birth_year')::smallint,
    p_patch->>'gender',
    (p_patch->>'joined_year')::smallint,
    coalesce(array(select jsonb_array_elements_text(coalesce(p_patch->'tags', '[]'::jsonb))), '{}'),
    p_patch->>'memo',
    auth.uid(),
    now()
  )
  on conflict (club_id, user_id) do update
  set
    birth_year = coalesce(excluded.birth_year, mp.birth_year),
    gender = coalesce(excluded.gender, mp.gender),
    joined_year = coalesce(excluded.joined_year, mp.joined_year),
    tags = coalesce(excluded.tags, mp.tags),
    memo = coalesce(excluded.memo, mp.memo),
    updated_by = auth.uid(),
    updated_at = now();
end;
$$;

revoke execute on function public.merge_member_reference_targets() from public, anon, authenticated;
revoke execute on function public.merge_member_references(uuid, uuid) from public, anon, authenticated;
grant execute on function public.merge_member_references(uuid, uuid) to service_role;
grant execute on function public.create_roster_link(uuid, uuid, int) to authenticated;
grant execute on function public.claim_roster_member(text) to authenticated;
grant execute on function public.update_member_private(uuid, uuid, jsonb) to authenticated;
grant select on public.roster_links to authenticated;
grant select on public.member_private to authenticated;

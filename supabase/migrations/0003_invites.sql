-- T-012: 초대 링크 RPC (docs/05_API create_invite·list_invites·revoke_invite·preview_invite)

create or replace function public.generate_invite_code()
returns char(6)
language plpgsql
as $$
declare
  -- 혼동 문자 제외: 0 O 1 I L
  alphabet text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  code text := '';
  i int;
begin
  for i in 1..6 loop
    code := code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
  end loop;
  return code;
end;
$$;

create or replace function public.create_invite(
  p_club_id uuid,
  p_expires_at timestamptz default null,
  p_max_uses int default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_code char(6);
  v_id uuid;
  v_try int := 0;
  v_url text;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if not public.can_invite(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.club_settings
    where club_id = p_club_id and operation_mode = 'roster'
  ) then
    raise exception 'INVITE_INVALID' using errcode = 'P0001';
  end if;

  loop
    v_code := public.generate_invite_code();
    begin
      insert into public.invites (club_id, code, created_by, expires_at, max_uses)
      values (p_club_id, v_code, v_uid, p_expires_at, p_max_uses)
      returning id into v_id;
      exit;
    exception when unique_violation then
      v_try := v_try + 1;
      if v_try > 20 then
        raise exception 'CONFLICT' using errcode = 'P0001';
      end if;
    end;
  end loop;

  v_url := '/invite/' || v_code;
  return jsonb_build_object('code', v_code, 'url', v_url, 'id', v_id);
end;
$$;

create or replace function public.list_invites(p_club_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_admin boolean;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if not public.is_club_member(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  v_admin := public.is_club_admin(p_club_id);

  return coalesce(
    (
      select jsonb_agg(row_to_json(x)::jsonb order by x.created_at desc)
      from (
        select
          i.id,
          i.code,
          i.created_by,
          i.used_count as uses,
          i.max_uses,
          i.expires_at,
          (i.revoked_at is not null) as revoked,
          i.created_at
        from public.invites i
        where i.club_id = p_club_id
          and (v_admin or i.created_by = v_uid)
      ) x
    ),
    '[]'::jsonb
  );
end;
$$;

create or replace function public.revoke_invite(p_invite_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.invites%rowtype;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;

  select * into v_row from public.invites where id = p_invite_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not (
    public.is_club_admin(v_row.club_id) or v_row.created_by = v_uid
  ) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  update public.invites
  set revoked_at = now()
  where id = p_invite_id and revoked_at is null;
end;
$$;

create or replace function public.preview_invite(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invite public.invites%rowtype;
  v_club public.clubs%rowtype;
  v_settings public.club_settings%rowtype;
  v_count int;
begin
  select * into v_invite from public.invites where code = upper(p_code);
  if not found then
    raise exception 'INVITE_INVALID' using errcode = 'P0001';
  end if;
  if v_invite.revoked_at is not null
     or (v_invite.expires_at is not null and v_invite.expires_at < now())
     or (v_invite.max_uses is not null and v_invite.used_count >= v_invite.max_uses)
  then
    raise exception 'INVITE_INVALID' using errcode = 'P0001';
  end if;

  select * into v_club from public.clubs where id = v_invite.club_id;
  select * into v_settings from public.club_settings where club_id = v_invite.club_id;
  if v_settings.operation_mode = 'roster' then
    raise exception 'INVITE_INVALID' using errcode = 'P0001';
  end if;

  select count(*)::int into v_count
  from public.club_members
  where club_id = v_invite.club_id and status = 'active';

  return jsonb_build_object(
    'code', v_invite.code,
    'club', jsonb_build_object(
      'id', v_club.id,
      'name', v_club.name,
      'sport', v_club.sport,
      'region', v_club.region,
      'emblem_path', v_club.emblem_path,
      'intro', v_club.intro
    ),
    'member_count', v_count,
    'requires_bylaw_consent', v_settings.require_bylaw_consent,
    'require_real_name', v_settings.require_real_name,
    'join_mode', v_settings.join_mode
  );
end;
$$;

revoke execute on function public.generate_invite_code() from public, anon, authenticated;
grant execute on function public.create_invite(uuid, timestamptz, int) to authenticated;
grant execute on function public.list_invites(uuid) to authenticated;
grant execute on function public.revoke_invite(uuid) to authenticated;
grant execute on function public.preview_invite(text) to anon, authenticated;

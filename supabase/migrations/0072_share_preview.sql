-- T-081 / FR-W02·W03·W05: 초대·공유 공개 미리보기 RPC (anon)
-- 시각 주입: set_config('clubuptree.freeze_now', '<timestamptz ISO>', true)
-- '오늘'/다음 일정 비교는 Asia/Seoul 달력·시각 기준

create or replace function public._share_now()
returns timestamptz
language sql
stable
set search_path = public
as $$
  select coalesce(
    nullif(current_setting('clubuptree.freeze_now', true), '')::timestamptz,
    now()
  );
$$;

revoke all on function public._share_now() from public, anon, authenticated;

-- 명부 운영 + readonly_share=none 이면 공유 착지 비허용
create or replace function public._share_allowed(p_club_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select not (
    s.operation_mode = 'roster' and s.readonly_share = 'none'
  )
  from public.club_settings s
  where s.club_id = p_club_id;
$$;

revoke all on function public._share_allowed(uuid) from public, anon, authenticated;

create or replace function public._share_club_json(p_club public.clubs, p_member_count int)
returns jsonb
language sql
immutable
set search_path = public
as $$
  select jsonb_build_object(
    'id', p_club.id,
    'name', p_club.name,
    'sport', p_club.sport,
    'region', p_club.region,
    'emblem_path', p_club.emblem_path,
    'intro', p_club.intro,
    'member_count', p_member_count
  );
$$;

revoke all on function public._share_club_json(public.clubs, int) from public, anon, authenticated;

-- preview_invite: 만료·다음 일정(회원 이름 없음). 시각은 _share_now 주입.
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
  v_now timestamptz := public._share_now();
  v_next jsonb;
begin
  select * into v_invite from public.invites where code = upper(p_code);
  if not found then
    raise exception 'INVITE_INVALID' using errcode = 'P0001';
  end if;
  if v_invite.revoked_at is not null
     or (v_invite.expires_at is not null and v_invite.expires_at < v_now)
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

  select jsonb_build_object(
    'title', e.title,
    'starts_at', e.starts_at,
    'place_name', e.place_name,
    'kind', e.kind,
    'round_kind', e.round_kind
  )
  into v_next
  from public.events e
  where e.club_id = v_invite.club_id
    and e.cancelled_at is null
    and e.starts_at >= v_now
  order by e.starts_at
  limit 1;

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
    'join_mode', v_settings.join_mode,
    'expires_at', v_invite.expires_at,
    'next_event', v_next
  );
end;
$$;

-- 일정 공유 미리보기 (비회원: 클럽명·제목·일시·장소만, 회원 이름 없음)
create or replace function public.preview_event(p_event_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event public.events%rowtype;
  v_club public.clubs%rowtype;
  v_count int;
begin
  if p_event_id is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;

  select * into v_event from public.events where id = p_event_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;

  select * into v_club from public.clubs where id = v_event.club_id;

  if not public._share_allowed(v_event.club_id) then
    return jsonb_build_object(
      'allowed', false,
      'reason', 'SHARE_DISABLED',
      'club', jsonb_build_object(
        'id', v_club.id,
        'name', v_club.name,
        'sport', v_club.sport
      )
    );
  end if;

  select count(*)::int into v_count
  from public.club_members
  where club_id = v_event.club_id and status = 'active';

  return jsonb_build_object(
    'allowed', true,
    'club', public._share_club_json(v_club, v_count),
    'event', jsonb_build_object(
      'id', v_event.id,
      'title', v_event.title,
      'starts_at', v_event.starts_at,
      'ends_at', v_event.ends_at,
      'place_name', v_event.place_name,
      'kind', v_event.kind,
      'round_kind', v_event.round_kind,
      'cancelled', v_event.cancelled_at is not null
    )
  );
end;
$$;

-- 경기 공유 미리보기 (세트 점수만, 참가자 이름 없음)
create or replace function public.preview_match(p_match_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_match public.matches%rowtype;
  v_club public.clubs%rowtype;
  v_count int;
  v_sets jsonb;
begin
  if p_match_id is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;

  select * into v_match from public.matches where id = p_match_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;

  select * into v_club from public.clubs where id = v_match.club_id;

  if not public._share_allowed(v_match.club_id) then
    return jsonb_build_object(
      'allowed', false,
      'reason', 'SHARE_DISABLED',
      'club', jsonb_build_object(
        'id', v_club.id,
        'name', v_club.name,
        'sport', v_club.sport
      )
    );
  end if;

  select count(*)::int into v_count
  from public.club_members
  where club_id = v_match.club_id and status = 'active';

  select coalesce(
    jsonb_agg(
      jsonb_build_object('set_no', s.set_no, 'side1', s.side1, 'side2', s.side2)
      order by s.set_no
    ),
    '[]'::jsonb
  )
  into v_sets
  from public.jokgu_sets s
  where s.match_id = v_match.id;

  return jsonb_build_object(
    'allowed', true,
    'club', public._share_club_json(v_club, v_count),
    'match', jsonb_build_object(
      'id', v_match.id,
      'sport', v_match.sport,
      'played_at', v_match.played_at,
      'status', v_match.status,
      'sets', v_sets
    )
  );
end;
$$;

-- 회칙 조항 공유 (T-064 전: 클럽 최소 정보만. 조항 본문은 앱에서)
create or replace function public.preview_bylaw(p_club_id uuid, p_article text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_club public.clubs%rowtype;
  v_count int;
  v_article text := nullif(trim(coalesce(p_article, '')), '');
begin
  if p_club_id is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;

  select * into v_club from public.clubs where id = p_club_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;

  if not public._share_allowed(p_club_id) then
    return jsonb_build_object(
      'allowed', false,
      'reason', 'SHARE_DISABLED',
      'club', jsonb_build_object(
        'id', v_club.id,
        'name', v_club.name,
        'sport', v_club.sport
      )
    );
  end if;

  select count(*)::int into v_count
  from public.club_members
  where club_id = p_club_id and status = 'active';

  return jsonb_build_object(
    'allowed', true,
    'club', public._share_club_json(v_club, v_count),
    'article', case
      when v_article is null then null
      else jsonb_build_object('ref', v_article, 'title', null, 'body', null)
    end,
    'content_available', false
  );
end;
$$;

revoke all on function public.preview_invite(text) from public;
revoke all on function public.preview_event(uuid) from public, anon, authenticated;
revoke all on function public.preview_match(uuid) from public, anon, authenticated;
revoke all on function public.preview_bylaw(uuid, text) from public, anon, authenticated;

grant execute on function public.preview_invite(text) to anon, authenticated;
grant execute on function public.preview_event(uuid) to anon, authenticated;
grant execute on function public.preview_match(uuid) to anon, authenticated;
grant execute on function public.preview_bylaw(uuid, text) to anon, authenticated;

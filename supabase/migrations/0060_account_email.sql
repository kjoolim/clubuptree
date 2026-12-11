-- T-010d 이메일로 한 계정 (FR-A34, 03 §5.1a, 05_API §2.0)
-- GoTrue는 카카오 id_token의 email을 카카오 인증 여부와 상관없이 '인증됨'으로 저장한다.
-- 그래서 카카오가 알려 준 인증 여부(is_email_valid && is_email_verified)를 Edge kakao-oidc가
-- 회원번호별로 기록하고, 계정 상태·연결 판단은 그 기록을 기준으로 한다.

create table public.kakao_email_checks (
  kakao_sub text primary key,
  email_verified boolean not null,
  checked_at timestamptz not null default now()
);

alter table public.kakao_email_checks enable row level security;
-- 클라이언트는 읽지도 쓰지도 않는다. Edge(service role)만 RPC로 쓴다.
revoke all on public.kakao_email_checks from public, anon, authenticated;
grant select, insert, update on public.kakao_email_checks to service_role;

-- 같은 이메일(대소문자 무시)을 계정 이메일로 쓰는 다른 계정. 그 계정 id는 서버 안에서만 쓴다.
-- 계정 이메일(auth.users.email)은 계정마다 고유하므로 그 이메일의 주인은 하나다.
create or replace function public.account_email_owner(p_emails text[], p_exclude uuid)
returns uuid
language sql
stable
security definer
set search_path = public, auth
as $$
  select u.id
  from auth.users u
  where u.email is not null
    and lower(u.email) = any (p_emails)
    and u.id is distinct from p_exclude
  limit 1;
$$;

create or replace function public.account_providers(p_user uuid)
returns text[]
language sql
stable
security definer
set search_path = public, auth
as $$
  select coalesce(array_agg(distinct i.provider order by i.provider), '{}'::text[])
  from auth.identities i
  where i.user_id = p_user;
$$;

-- 이 계정이 쓰는 이메일(계정 이메일 + 연결된 수단의 이메일) 중 하나를 다른 계정이 쓰면 그 계정
create or replace function public.account_conflict_owner(p_user uuid)
returns uuid
language sql
stable
security definer
set search_path = public, auth
as $$
  select public.account_email_owner(
    (
      select coalesce(array_agg(distinct lower(e)), '{}'::text[])
      from (
        select u.email as e from auth.users u where u.id = p_user
        union all
        select i.email from auth.identities i where i.user_id = p_user
      ) s
      where e is not null and btrim(e) <> ''
    ),
    p_user
  );
$$;

-- 로그인 직후 매번 (05_API §2.0). conflict에는 상대 계정의 수단 이름만 준다(id·닉네임 없음).
create or replace function public.account_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_confirmed boolean;
  v_verified boolean;
  v_other uuid;
begin
  if v_uid is null then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;

  select lower(nullif(btrim(u.email), '')), u.email_confirmed_at is not null
    into v_email, v_confirmed
  from auth.users u
  where u.id = v_uid;

  -- 카카오는 우리가 기록한 카카오 인증 결과로만 판단한다(GoTrue 값은 쓰지 않음)
  v_verified := v_email is not null and coalesce(v_confirmed, false) and exists (
    select 1
    from auth.identities i
    where i.user_id = v_uid
      and lower(i.email) = v_email
      and (
        (i.provider = 'kakao' and exists (
          select 1 from public.kakao_email_checks k
          where k.kakao_sub = i.provider_id and k.email_verified
        ))
        or i.provider = 'email'
        or (i.provider not in ('kakao', 'email')
            and coalesce((i.identity_data ->> 'email_verified')::boolean, false))
      )
  );

  v_other := public.account_conflict_owner(v_uid);

  return jsonb_build_object(
    'email', v_email,
    'email_verified', v_verified,
    'providers', to_jsonb(public.account_providers(v_uid)),
    'needs_email', v_email is null,
    'conflict', case
      when v_other is null then null
      else jsonb_build_object('providers', to_jsonb(public.account_providers(v_other)))
    end
  );
end;
$$;

-- Edge kakao-oidc exchange 전용. 카카오 인증 결과를 기록하고, 미인증 이메일이 다른 계정과
-- 겹치면 conflict를 돌려준다(그때는 id_token을 주지 않는다 — GoTrue가 그 계정에 자동 연결하므로).
create or replace function public.kakao_exchange_check(
  p_sub text,
  p_email text,
  p_verified boolean,
  p_caller uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_email text := lower(nullif(btrim(p_email), ''));
  v_owner uuid;
begin
  if p_sub is null or btrim(p_sub) = '' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  insert into public.kakao_email_checks(kakao_sub, email_verified, checked_at)
  values (p_sub, coalesce(p_verified, false), now())
  on conflict (kakao_sub) do update
    set email_verified = excluded.email_verified, checked_at = excluded.checked_at;

  if coalesce(p_verified, false) or v_email is null then
    return jsonb_build_object('conflict', false);
  end if;
  -- 이미 가입한 카카오 회원은 GoTrue가 그 계정으로 로그인시킨다(연결 판단 없음)
  if exists (select 1 from auth.identities i where i.provider = 'kakao' and i.provider_id = p_sub) then
    return jsonb_build_object('conflict', false);
  end if;

  v_owner := public.account_email_owner(array[v_email], null);
  if v_owner is null or v_owner = p_caller then
    return jsonb_build_object('conflict', false);
  end if;
  return jsonb_build_object('conflict', true, 'providers', to_jsonb(public.account_providers(v_owner)));
end;
$$;

-- 계정에 클럽·기록·명부 연결이 하나라도 있으면 true. 본인 설정(알림·푸시)은 데이터로 보지 않는다.
-- profiles·auth.users를 참조하는 외래 키를 실행 시점에 훑어서 새 테이블도 빠지지 않게 한다.
create or replace function public.account_has_data(p_user uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  r record;
  v_found boolean;
begin
  for r in
    select c.conrelid::regclass as tbl, a.attname as col
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    join pg_class cl on cl.oid = c.conrelid
    join pg_namespace n on n.oid = cl.relnamespace
    where c.contype = 'f'
      and n.nspname = 'public'
      and c.confrelid in ('public.profiles'::regclass, 'auth.users'::regclass)
      and not (cl.relname = 'profiles' and a.attname = 'id')
      and cl.relname not in ('notification_prefs', 'notifications', 'push_tokens')
  loop
    execute format('select exists (select 1 from %s where %I = $1)', r.tbl, r.col)
      into v_found using p_user;
    if v_found then
      return true;
    end if;
  end loop;
  return false;
end;
$$;

-- Edge account-cleanup 전용: 'ok' | 'no_conflict' | 'not_empty'
create or replace function public.account_cleanup_check(p_user uuid)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if public.account_conflict_owner(p_user) is null then
    return 'no_conflict';
  end if;
  if public.account_has_data(p_user) then
    return 'not_empty';
  end if;
  return 'ok';
end;
$$;

revoke execute on function public.account_email_owner(text[], uuid) from public, anon, authenticated;
revoke execute on function public.account_providers(uuid) from public, anon, authenticated;
revoke execute on function public.account_conflict_owner(uuid) from public, anon, authenticated;
revoke execute on function public.account_status() from public, anon;
revoke execute on function public.kakao_exchange_check(text, text, boolean, uuid) from public, anon, authenticated;
revoke execute on function public.account_has_data(uuid) from public, anon, authenticated;
revoke execute on function public.account_cleanup_check(uuid) from public, anon, authenticated;

grant execute on function public.account_status() to authenticated;
grant execute on function public.kakao_exchange_check(text, text, boolean, uuid) to service_role;
grant execute on function public.account_cleanup_check(uuid) to service_role;

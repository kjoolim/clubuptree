-- T-074: 저장 용량 팩 시드·구독·수동 부여 (FR-G14~G16, SCR-423)
-- free 5GB 유지 + 클럽 단위 용량 팩(+20/50/100GB). plus/pro 비활성.
-- 결제 OFF(billing_enabled=false). 운영자 수동 부여만.
-- migration 0103 (main 0102+1)

-- ══════════════════════════════════════════════════════════════
-- 1. plans: 연 가격 열 + 시드 교체
-- ══════════════════════════════════════════════════════════════

alter table public.plans
  add column if not exists price_annual_minor bigint not null default 0
    check (price_annual_minor >= 0);

comment on column public.plans.price_annual_minor is
  '연 결제 가격(최소 통화 단위). 0이면 연 상품 없음 (FR-G14)';

-- 레거시 base 플랜 비활성 (0096 시드 행은 유지)
update public.plans
set active = false
where code in ('plus', 'pro');

-- 기존 addon_50g 가격·연가 갱신 (코드·용량 유지 → 0096 quota 단언 유지)
update public.plans
set
  price_minor = 3900,
  price_annual_minor = 39000,
  store_product_ids = jsonb_build_object(
    'ios', 'clubuptree.addon50g',
    'android', 'clubuptree.addon50g',
    'rc_entitlement', 'addon_50g',
    'period', 'monthly'
  ),
  active = true
where code = 'addon_50g';

update public.plans
set price_annual_minor = 0
where code = 'free';

insert into public.plans (
  code, kind, quota_bytes, max_video_sec, max_video_bytes,
  original_quality, price_minor, price_annual_minor, currency, store_product_ids, active
) values
  (
    'addon_20g', 'addon', 21474836480, 0, 0,
    false, 1900, 19000, 'KRW',
    '{"ios":"clubuptree.addon20g","android":"clubuptree.addon20g","rc_entitlement":"addon_20g","period":"monthly"}'::jsonb,
    true
  ),
  (
    'addon_100g', 'addon', 107374182400, 0, 0,
    false, 6900, 69000, 'KRW',
    '{"ios":"clubuptree.addon100g","android":"clubuptree.addon100g","rc_entitlement":"addon_100g","period":"monthly"}'::jsonb,
    true
  )
on conflict (code) do update set
  kind = excluded.kind,
  quota_bytes = excluded.quota_bytes,
  max_video_sec = excluded.max_video_sec,
  max_video_bytes = excluded.max_video_bytes,
  original_quality = excluded.original_quality,
  price_minor = excluded.price_minor,
  price_annual_minor = excluded.price_annual_minor,
  currency = excluded.currency,
  store_product_ids = excluded.store_product_ids,
  active = excluded.active;

-- 활성: free + addon_20g + addon_50g + addon_100g = 4 (0096 active count 유지)

-- ══════════════════════════════════════════════════════════════
-- 2. app_feature_flags (billing_enabled=false)
-- ══════════════════════════════════════════════════════════════

create table public.app_feature_flags (
  key text primary key,
  enabled boolean not null default false,
  updated_at timestamptz not null default now()
);
comment on table public.app_feature_flags is
  '앱 기능 플래그. billing_enabled 등 (T-074 파일럿 결제 OFF)';

alter table public.app_feature_flags enable row level security;

create policy app_feature_flags_select on public.app_feature_flags
  for select to authenticated
  using (true);

revoke all on table public.app_feature_flags from public, anon, authenticated;
grant select on table public.app_feature_flags to authenticated;
grant all on table public.app_feature_flags to service_role;

insert into public.app_feature_flags (key, enabled)
values ('billing_enabled', false)
on conflict (key) do update set enabled = excluded.enabled, updated_at = now();

create or replace function public.is_billing_enabled()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select enabled from public.app_feature_flags where key = 'billing_enabled'),
    false
  );
$$;

comment on function public.is_billing_enabled() is
  '결제 기능 플래그 (파일럿 false). FR-G15';

revoke all on function public.is_billing_enabled() from public, anon, authenticated;
grant execute on function public.is_billing_enabled() to authenticated, service_role;

-- ══════════════════════════════════════════════════════════════
-- 3. platform_admins + is_platform_admin
-- ══════════════════════════════════════════════════════════════

create table public.platform_admins (
  user_id uuid primary key references public.profiles on delete cascade,
  created_at timestamptz not null default now()
);
comment on table public.platform_admins is
  '플랫폼 운영자. 용량 팩 수동 부여 등 (T-074). 클라이언트 쓰기 없음';

alter table public.platform_admins enable row level security;
-- 정책 없음: 클라이언트 직접 접근 거부 (P6)

revoke all on table public.platform_admins from public, anon, authenticated;
grant all on table public.platform_admins to service_role;

create or replace function public.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.platform_admins a
    where a.user_id = auth.uid()
  );
$$;

comment on function public.is_platform_admin() is
  '플랫폼 운영자 여부 (T-074 수동 부여)';

revoke all on function public.is_platform_admin() from public, anon, authenticated;
grant execute on function public.is_platform_admin() to authenticated, service_role;

-- ══════════════════════════════════════════════════════════════
-- 4. club_subscriptions (04 §10, P6)
-- ══════════════════════════════════════════════════════════════

create table public.club_subscriptions (
  club_id uuid primary key references public.clubs on delete cascade,
  plan_code text not null references public.plans (code) default 'free',
  addons jsonb not null default '[]'::jsonb,
  payer_user_id uuid references public.profiles,
  provider text not null default 'manual'
    check (provider in ('manual', 'revenuecat', 'pg')),
  status text not null default 'active'
    check (status in ('active', 'grace', 'expired', 'cancelled')),
  current_period_end timestamptz,
  grace_until timestamptz,
  updated_at timestamptz not null default now(),
  constraint club_subscriptions_addons_array check (jsonb_typeof(addons) = 'array')
);
comment on table public.club_subscriptions is
  '클럽 용량 구독·팩 (FR-G14~G16). 서버·수동 부여 RPC만 변경';

alter table public.club_subscriptions enable row level security;
-- P6: 클라이언트 쓰기 정책 없음. 운영진 읽기만 (대시보드·안내)

create policy club_subscriptions_select_admin on public.club_subscriptions
  for select to authenticated
  using (public.is_club_admin(club_id));

revoke all on table public.club_subscriptions from public, anon, authenticated;
grant select on table public.club_subscriptions to authenticated;
grant all on table public.club_subscriptions to service_role;

-- 기존·신규 클럽 기본 구독 행
insert into public.club_subscriptions (club_id, plan_code, addons, provider, status)
select c.id, 'free', '[]'::jsonb, 'manual', 'active'
from public.clubs c
on conflict (club_id) do nothing;

create or replace function public.ensure_club_subscription()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.club_subscriptions (club_id, plan_code, addons, provider, status)
  values (new.id, 'free', '[]'::jsonb, 'manual', 'active')
  on conflict (club_id) do nothing;
  return new;
end;
$$;

drop trigger if exists clubs_ensure_subscription on public.clubs;
create trigger clubs_ensure_subscription
  after insert on public.clubs
  for each row
  execute function public.ensure_club_subscription();

revoke all on function public.ensure_club_subscription() from public, anon, authenticated;
grant execute on function public.ensure_club_subscription() to service_role;

-- ══════════════════════════════════════════════════════════════
-- 5. 한도 계산 + 적용
-- ══════════════════════════════════════════════════════════════

create or replace function public.compute_club_quota_bytes(
  p_plan_code text,
  p_addons jsonb
)
returns bigint
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_base bigint;
  v_total bigint;
  v_item jsonb;
  v_code text;
  v_qty numeric;
  v_addon bigint;
begin
  select p.quota_bytes into v_base
  from public.plans p
  where p.code = p_plan_code and p.kind = 'base';
  if v_base is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  v_total := v_base;
  if p_addons is null or jsonb_typeof(p_addons) <> 'array' then
    return v_total;
  end if;

  for v_item in select * from jsonb_array_elements(p_addons)
  loop
    v_code := v_item->>'code';
    v_qty := coalesce((v_item->>'qty')::numeric, 0);
    if v_code is null or v_qty is null or v_qty <= 0 then
      continue;
    end if;
    select p.quota_bytes into v_addon
    from public.plans p
    where p.code = v_code and p.kind = 'addon' and p.active;
    if v_addon is null then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    v_total := v_total + (v_addon * floor(v_qty)::bigint);
  end loop;

  return v_total;
end;
$$;

comment on function public.compute_club_quota_bytes(text, jsonb) is
  '기본 플랜 + 활성 팩 용량 합 (FR-G14, core computeQuotaBytes와 동일)';

revoke all on function public.compute_club_quota_bytes(text, jsonb)
  from public, anon, authenticated;
grant execute on function public.compute_club_quota_bytes(text, jsonb)
  to authenticated, service_role;

create or replace function public.apply_club_storage_quota(p_club_id uuid)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sub public.club_subscriptions%rowtype;
  v_quota bigint;
begin
  if p_club_id is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select * into v_sub
  from public.club_subscriptions
  where club_id = p_club_id
  for update;
  if not found then
    insert into public.club_subscriptions (club_id, plan_code, addons, provider, status)
    values (p_club_id, 'free', '[]'::jsonb, 'manual', 'active')
    returning * into v_sub;
  end if;

  v_quota := public.compute_club_quota_bytes(v_sub.plan_code, v_sub.addons);

  update public.storage_usage
  set quota_bytes = v_quota
  where club_id = p_club_id;

  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;

  return v_quota;
end;
$$;

comment on function public.apply_club_storage_quota(uuid) is
  'club_subscriptions 기준으로 storage_usage.quota_bytes 재계산';

revoke all on function public.apply_club_storage_quota(uuid)
  from public, anon, authenticated;
grant execute on function public.apply_club_storage_quota(uuid) to service_role;

-- ══════════════════════════════════════════════════════════════
-- 6. 수동 부여 RPC (service_role 또는 platform_admin)
-- ══════════════════════════════════════════════════════════════

create or replace function public.grant_club_storage_addon(
  p_club_id uuid,
  p_addon_code text,
  p_qty integer default 1
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sub public.club_subscriptions%rowtype;
  v_addons jsonb;
  v_found boolean := false;
  v_item jsonb;
  v_new jsonb := '[]'::jsonb;
  v_code text;
  v_qty int;
  v_quota bigint;
  v_jwt_role text;
begin
  if p_club_id is null or p_addon_code is null or p_qty is null or p_qty < 0 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  v_jwt_role := coalesce(
    nullif(auth.role(), ''),
    nullif(current_setting('request.jwt.claim.role', true), '')
  );

  -- 플랫폼 관리자 또는 service_role(JWT claim)만. 클럽 운영진·일반 회원 거부.
  if not (
    public.is_platform_admin()
    or v_jwt_role = 'service_role'
  ) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  if not exists (select 1 from public.clubs where id = p_club_id) then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;

  if not exists (
    select 1 from public.plans p
    where p.code = p_addon_code and p.kind = 'addon' and p.active
  ) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select * into v_sub
  from public.club_subscriptions
  where club_id = p_club_id
  for update;
  if not found then
    insert into public.club_subscriptions (club_id, plan_code, addons, provider, status)
    values (p_club_id, 'free', '[]'::jsonb, 'manual', 'active')
    returning * into v_sub;
  end if;

  v_addons := coalesce(v_sub.addons, '[]'::jsonb);
  for v_item in select * from jsonb_array_elements(v_addons)
  loop
    v_code := v_item->>'code';
    v_qty := coalesce((v_item->>'qty')::int, 0);
    if v_code = p_addon_code then
      v_found := true;
      if p_qty = 0 then
        continue; -- 제거
      end if;
      v_new := v_new || jsonb_build_array(
        jsonb_build_object('code', v_code, 'qty', p_qty)
      );
    else
      if v_qty > 0 then
        v_new := v_new || jsonb_build_array(
          jsonb_build_object('code', v_code, 'qty', v_qty)
        );
      end if;
    end if;
  end loop;

  if not v_found and p_qty > 0 then
    v_new := v_new || jsonb_build_array(
      jsonb_build_object('code', p_addon_code, 'qty', p_qty)
    );
  end if;

  update public.club_subscriptions
  set
    addons = v_new,
    plan_code = 'free',
    provider = case
      when provider in ('revenuecat', 'pg') then provider
      else 'manual'
    end,
    status = 'active',
    updated_at = now()
  where club_id = p_club_id
  returning * into v_sub;

  v_quota := public.apply_club_storage_quota(p_club_id);

  return jsonb_build_object(
    'club_id', p_club_id,
    'plan_code', v_sub.plan_code,
    'addons', v_sub.addons,
    'quota_bytes', v_quota,
    'billing_enabled', public.is_billing_enabled()
  );
end;
$$;

comment on function public.grant_club_storage_addon(uuid, text, integer) is
  '운영자 수동 용량 팩 부여/갱신/제거(qty=0). service_role·platform_admin 전용 (T-074)';

revoke all on function public.grant_club_storage_addon(uuid, text, integer)
  from public, anon, authenticated;
grant execute on function public.grant_club_storage_addon(uuid, text, integer)
  to authenticated, service_role;

-- ══════════════════════════════════════════════════════════════
-- 7. get_storage_dashboard: 구독 기준 plan_code
-- ══════════════════════════════════════════════════════════════

create or replace function public.get_storage_dashboard(p_club_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.storage_usage%rowtype;
  v_pct numeric;
  v_plan text;
  v_addons jsonb;
  v_albums jsonb;
  v_large jsonb;
begin
  if p_club_id is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if auth.uid() is null then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  select * into v from public.storage_usage where club_id = p_club_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;

  if v.quota_bytes > 0 then
    v_pct := round(((v.used_bytes + v.reserved_bytes)::numeric / v.quota_bytes) * 100, 1);
  else
    v_pct := case when (v.used_bytes + v.reserved_bytes) > 0 then 100 else 0 end;
  end if;

  select s.plan_code, s.addons
  into v_plan, v_addons
  from public.club_subscriptions s
  where s.club_id = p_club_id;

  if v_plan is null then
    v_plan := 'free';
    v_addons := '[]'::jsonb;
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'album_id', x.album_id,
      'title', x.title,
      'bytes', x.bytes,
      'file_count', x.file_count
    )
    order by x.bytes desc
  ), '[]'::jsonb)
  into v_albums
  from (
    select
      a.id as album_id,
      a.title,
      coalesce(sum(m.total_bytes), 0)::bigint as bytes,
      count(m.id)::int as file_count
    from public.albums a
    left join public.media m
      on m.album_id = a.id
     and m.status = 'ready'
     and m.deleted_at is null
    where a.club_id = p_club_id
    group by a.id, a.title
  ) x;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'media_id', y.id,
      'album_id', y.album_id,
      'album_title', y.album_title,
      'kind', y.kind,
      'total_bytes', y.total_bytes,
      'created_at', y.created_at
    )
    order by y.total_bytes desc
  ), '[]'::jsonb)
  into v_large
  from (
    select
      m.id,
      m.album_id,
      a.title as album_title,
      m.kind,
      m.total_bytes,
      m.created_at
    from public.media m
    left join public.albums a on a.id = m.album_id
    where m.club_id = p_club_id
      and m.status = 'ready'
      and m.deleted_at is null
    order by m.total_bytes desc
    limit 50
  ) y;

  return jsonb_build_object(
    'club_id', p_club_id,
    'used_bytes', v.used_bytes,
    'reserved_bytes', v.reserved_bytes,
    'quota_bytes', v.quota_bytes,
    'file_count', v.file_count,
    'last_alert_pct', v.last_alert_pct,
    'reconciled_at', v.reconciled_at,
    'usage_pct', v_pct,
    'plan_code', v_plan,
    'addons', coalesce(v_addons, '[]'::jsonb),
    'billing_enabled', public.is_billing_enabled(),
    'albums', v_albums,
    'large_media', v_large
  );
end;
$$;

comment on function public.get_storage_dashboard(uuid) is
  '운영진 용량 대시보드 (FR-G12, SCR-422). 구독·팩·billing_enabled 포함';

revoke all on function public.get_storage_dashboard(uuid) from public, anon, authenticated;
grant execute on function public.get_storage_dashboard(uuid) to authenticated, service_role;

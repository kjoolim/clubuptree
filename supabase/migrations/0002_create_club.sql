-- T-011: create_club + club_titles/club_terms + 홈 레이아웃·용량 (docs/04 §2·§6-2·§9·§10)

-- 운영 방식·명부 공개 범위 (FR-A22) — T-018 UI, 생성 시 setup으로 설정
alter table public.club_settings
  add column if not exists operation_mode text not null default 'invite'
    check (operation_mode in ('invite', 'roster')),
  add column if not exists readonly_share text not null default 'none'
    check (readonly_share in ('none', 'cards', 'link'));

create table public.club_terms (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs on delete cascade,
  name text not null,
  starts_on date not null,
  ends_on date,
  status text not null default 'active' check (status in ('planned', 'active', 'closed')),
  created_at timestamptz not null default now()
);
create unique index one_active_term on public.club_terms (club_id) where status = 'active';

create table public.club_titles (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs on delete cascade,
  name text not null,
  role public.club_role not null default 'admin',
  is_owner boolean not null default false,
  sort_order int not null default 0,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  check (is_owner = (role = 'owner'))
);
create unique index one_owner_title on public.club_titles (club_id) where is_owner;
create unique index club_title_name on public.club_titles (club_id, name) where archived_at is null;

create table public.term_officers (
  term_id uuid references public.club_terms on delete cascade,
  user_id uuid references public.profiles,
  title_id uuid references public.club_titles,
  title text not null,
  role public.club_role not null,
  primary key (term_id, user_id)
);

create table public.home_layouts (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs on delete cascade,
  status text not null check (status in ('draft', 'published', 'archived')),
  blocks jsonb not null,
  template text,
  published_by uuid references public.profiles,
  published_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index one_published_layout on public.home_layouts (club_id) where status = 'published';

create table public.storage_usage (
  club_id uuid primary key references public.clubs on delete cascade,
  used_bytes bigint not null default 0,
  reserved_bytes bigint not null default 0,
  quota_bytes bigint not null,
  file_count int not null default 0,
  last_alert_pct int not null default 0,
  reconciled_at timestamptz,
  constraint within_quota check (used_bytes + reserved_bytes <= quota_bytes + 52428800)
);

create table public.audit_logs (
  id bigserial primary key,
  club_id uuid,
  actor_id uuid,
  action text not null,
  target text not null,
  before jsonb,
  after jsonb,
  created_at timestamptz not null default now()
);

alter table public.club_terms enable row level security;
alter table public.club_titles enable row level security;
alter table public.term_officers enable row level security;
alter table public.home_layouts enable row level security;
alter table public.storage_usage enable row level security;
alter table public.audit_logs enable row level security;

-- P12: 회원 읽기 (titles·terms·officers), 쓰기는 RPC
create policy club_terms_select_member on public.club_terms
  for select using (public.is_club_member(club_id));
create policy club_titles_select_member on public.club_titles
  for select using (public.is_club_member(club_id));
create policy term_officers_select_member on public.term_officers
  for select using (
    exists (
      select 1 from public.club_terms t
      where t.id = term_id and public.is_club_member(t.club_id)
    )
  );

-- P1/P2 home_layouts
create policy home_layouts_select_member on public.home_layouts
  for select using (public.is_club_member(club_id) and status = 'published');
create policy home_layouts_write_admin on public.home_layouts
  for all using (public.is_club_admin(club_id))
  with check (public.is_club_admin(club_id));

-- P6/P7 storage_usage: 운영진 읽기만, 쓰기 없음
create policy storage_usage_select_admin on public.storage_usage
  for select using (public.is_club_admin(club_id));

-- audit_logs: 운영진 읽기만 (P6 쓰기 없음)
create policy audit_logs_select_admin on public.audit_logs
  for select using (club_id is not null and public.is_club_admin(club_id));

create or replace function public.default_home_blocks(p_template text)
returns jsonb
language sql
immutable
as $$
  select case p_template
    when 'ranking_first' then
      '[{"key":"ranking_top","enabled":true,"ord":1,"config":{}},{"key":"next_event","enabled":true,"ord":2,"config":{}},{"key":"pinned_notice","enabled":true,"ord":3,"config":{}}]'::jsonb
    when 'community_first' then
      '[{"key":"pinned_notice","enabled":true,"ord":1,"config":{}},{"key":"next_event","enabled":true,"ord":2,"config":{}},{"key":"ranking_top","enabled":true,"ord":3,"config":{}}]'::jsonb
    else
      '[{"key":"next_event","enabled":true,"ord":1,"config":{}},{"key":"pinned_notice","enabled":true,"ord":2,"config":{}},{"key":"ranking_top","enabled":true,"ord":3,"config":{}}]'::jsonb
  end;
$$;

create or replace function public.create_club(
  p_name text,
  p_sport public.sport_code,
  p_region text default null,
  p_country char(2) default 'KR',
  p_template text default 'event_first',
  p_setup jsonb default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_club_id uuid;
  v_template text := coalesce(nullif(p_template, ''), 'event_first');
  v_operation_mode text := coalesce(p_setup->>'operation_mode', 'invite');
  v_readonly_share text := coalesce(p_setup->>'readonly_share', 'none');
  v_term_name text := coalesce(
    nullif(p_setup->>'term_name', ''),
    to_char(timezone('Asia/Seoul', now()), 'YYYY') || '년 운영진'
  );
  v_term_starts date := coalesce(
    (p_setup->>'term_starts_on')::date,
    (timezone('Asia/Seoul', now()))::date
  );
  v_term_id uuid;
  v_owner_title_id uuid;
  v_title record;
  v_titles jsonb := coalesce(p_setup->'titles', '[]'::jsonb);
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if char_length(p_name) < 2 or char_length(p_name) > 30 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if v_template not in ('event_first', 'ranking_first', 'community_first') then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if v_operation_mode not in ('invite', 'roster') then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if v_readonly_share not in ('none', 'cards', 'link') then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  insert into public.clubs (name, sport, region, country, created_by)
  values (p_name, p_sport, p_region, coalesce(p_country, 'KR'), v_uid)
  returning id into v_club_id;

  insert into public.club_settings (club_id, operation_mode, readonly_share)
  values (v_club_id, v_operation_mode, v_readonly_share);

  insert into public.club_members (club_id, user_id, role, status)
  values (v_club_id, v_uid, 'owner', 'active');

  insert into public.home_layouts (club_id, status, blocks, template, published_by, published_at)
  values (
    v_club_id,
    'published',
    public.default_home_blocks(v_template),
    v_template,
    v_uid,
    now()
  );

  -- Free 5GB
  insert into public.storage_usage (club_id, quota_bytes)
  values (v_club_id, 5368709120);

  if jsonb_array_length(v_titles) = 0 then
    v_titles := '[
      {"name":"회장","role":"owner","is_owner":true,"sort_order":0},
      {"name":"총무","role":"admin","is_owner":false,"sort_order":1},
      {"name":"경기이사","role":"admin","is_owner":false,"sort_order":2}
    ]'::jsonb;
  end if;

  for v_title in
    select * from jsonb_to_recordset(v_titles) as x(
      name text, role text, is_owner boolean, sort_order int
    )
  loop
    insert into public.club_titles (club_id, name, role, is_owner, sort_order)
    values (
      v_club_id,
      v_title.name,
      v_title.role::public.club_role,
      coalesce(v_title.is_owner, v_title.role = 'owner'),
      coalesce(v_title.sort_order, 0)
    );
  end loop;

  select id into v_owner_title_id
  from public.club_titles
  where club_id = v_club_id and is_owner
  limit 1;

  if v_owner_title_id is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  insert into public.club_terms (club_id, name, starts_on, status)
  values (v_club_id, v_term_name, v_term_starts, 'active')
  returning id into v_term_id;

  insert into public.term_officers (term_id, user_id, title_id, title, role)
  values (
    v_term_id,
    v_uid,
    v_owner_title_id,
    (select name from public.club_titles where id = v_owner_title_id),
    'owner'
  );

  insert into public.audit_logs (club_id, actor_id, action, target, after)
  values (
    v_club_id,
    v_uid,
    'club.create',
    v_club_id::text,
    jsonb_build_object(
      'operation_mode', v_operation_mode,
      'template', v_template,
      'term_name', v_term_name
    )
  );

  return v_club_id;
end;
$$;

revoke execute on function public.default_home_blocks(text) from public, anon, authenticated;
grant execute on function public.create_club(text, public.sport_code, text, char, text, jsonb)
  to authenticated;

grant select on public.club_terms to authenticated;
grant select on public.club_titles to authenticated;
grant select on public.term_officers to authenticated;
grant select on public.home_layouts to authenticated;
grant select on public.storage_usage to authenticated;
grant select on public.audit_logs to authenticated;

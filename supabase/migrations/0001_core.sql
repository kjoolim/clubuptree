-- T-004: 핵심 스키마 (docs/04_DATA_MODEL.md §1·§2, RLS P1·P2·P3·P9)

create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_trgm with schema extensions;

create type public.sport_code as enum ('golf', 'jokgu');
create type public.club_role as enum ('owner', 'admin', 'member');
create type public.member_status as enum ('pending', 'active', 'left', 'banned');
create type public.rsvp_status as enum ('going', 'not_going', 'maybe', 'waitlist');
create type public.match_status as enum ('draft', 'pending', 'confirmed', 'disputed', 'void');
create type public.team_policy as enum ('admins_only', 'admins_and_facilitators', 'all_members');
create type public.media_status as enum ('reserved', 'ready', 'hidden', 'deleted');
create type public.media_kind as enum ('image', 'video');
create type public.rating_metric as enum ('elo', 'handicap_screen', 'handicap_field');
create type public.vote_status as enum ('open', 'passed', 'rejected', 'cancelled');

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  nickname text not null check (char_length(nickname) between 1 and 20),
  avatar_path text,
  locale text not null default 'ko',
  timezone text not null default 'Asia/Seoul',
  distance_unit text not null default 'm' check (distance_unit in ('m', 'yd')),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

create table public.clubs (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 30),
  sport public.sport_code not null,
  region text,
  country char(2) not null default 'KR',
  intro text,
  emblem_path text,
  cover_path text,
  theme_color text not null default '#2E7D32',
  founded_on date,
  club_xp bigint not null default 0,
  club_level int not null default 1,
  created_by uuid not null references public.profiles,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger clubs_set_updated_at
before update on public.clubs
for each row execute function public.set_updated_at();

create table public.club_members (
  club_id uuid references public.clubs on delete cascade,
  user_id uuid references public.profiles on delete cascade,
  role public.club_role not null default 'member',
  status public.member_status not null default 'active',
  xp bigint not null default 0,
  level int not null default 1,
  equipped_title_id uuid,
  is_facilitator boolean not null default false,
  display_name text check (char_length(display_name) between 1 and 20),
  join_message text,
  invited_via uuid,
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  removed_by uuid references public.profiles,
  removed_reason text,
  rejoin_blocked boolean not null default false,
  primary key (club_id, user_id)
);

create index club_members_active_user_idx
  on public.club_members (user_id)
  where status = 'active';

create table public.club_settings (
  club_id uuid primary key references public.clubs on delete cascade,
  join_mode text not null default 'auto' check (join_mode in ('auto', 'approval')),
  invite_policy text not null default 'admins_only'
    check (invite_policy in ('admins_only', 'all_members')),
  require_real_name boolean not null default false,
  visibility text not null default 'private' check (visibility in ('private', 'public')),
  public_slug text unique check (public_slug ~ '^[a-z0-9-]{3,40}$'),
  require_bylaw_consent boolean not null default false,
  auto_confirm_hours int not null default 48,
  team_making_policy public.team_policy not null default 'admins_only',
  season_months int not null default 6,
  jokgu_players int not null default 4 check (jokgu_players in (3, 4)),
  jokgu_sets_to_win int not null default 2,
  jokgu_points_per_set int not null default 15,
  jokgu_deuce_cap int,
  golf_handicap_uses_local_rules boolean not null default false,
  quiet_start int not null default 22 check (quiet_start between 0 and 23),
  quiet_end int not null default 8 check (quiet_end between 0 and 23),
  payer_user_id uuid references public.profiles,
  updated_at timestamptz not null default now()
);

create trigger club_settings_set_updated_at
before update on public.club_settings
for each row execute function public.set_updated_at();

create table public.invites (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs on delete cascade,
  code char(6) not null unique,
  created_by uuid not null references public.profiles,
  expires_at timestamptz,
  max_uses int,
  used_count int not null default 0,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create or replace function public.is_club_member(p_club uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.club_members
    where club_id = p_club
      and user_id = auth.uid()
      and status = 'active'
  );
$$;

create or replace function public.is_club_admin(p_club uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.club_members
    where club_id = p_club
      and user_id = auth.uid()
      and status = 'active'
      and role in ('owner', 'admin')
  );
$$;

create or replace function public.can_pay_for_club(p_club uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.club_members m
    left join public.club_settings s on s.club_id = m.club_id
    where m.club_id = p_club
      and m.user_id = auth.uid()
      and m.status = 'active'
      and (m.role = 'owner' or s.payer_user_id = auth.uid())
  );
$$;

create or replace function public.can_invite(p_club uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_club_admin(p_club)
      or (
        public.is_club_member(p_club)
        and exists (
          select 1
          from public.club_settings
          where club_id = p_club
            and invite_policy = 'all_members'
        )
      );
$$;

create or replace view public.club_directory
with (security_invoker = false)
as
select
  c.id,
  c.name,
  c.sport,
  c.region,
  c.country,
  c.intro,
  c.emblem_path,
  c.cover_path,
  c.club_level,
  s.public_slug,
  (
    select count(*)
    from public.club_members m
    where m.club_id = c.id
      and m.status = 'active'
  ) as member_count
from public.clubs c
join public.club_settings s on s.club_id = c.id
where s.visibility = 'public';

-- P9: 공개 열만 노출 (removed_reason 제외)
create or replace view public.club_members_public
with (security_invoker = true)
as
select
  club_id,
  user_id,
  role,
  status,
  level,
  is_facilitator,
  display_name,
  joined_at
from public.club_members
where status = 'active'
   or user_id = auth.uid();

alter table public.profiles enable row level security;
alter table public.clubs enable row level security;
alter table public.club_members enable row level security;
alter table public.club_settings enable row level security;
alter table public.invites enable row level security;

-- profiles: 본인 행 (P3 유사)
create policy profiles_select_own on public.profiles
  for select using (id = auth.uid());
create policy profiles_update_own on public.profiles
  for update using (id = auth.uid()) with check (id = auth.uid());
create policy profiles_insert_own on public.profiles
  for insert with check (id = auth.uid());

-- clubs: P1 읽기
create policy clubs_select_member on public.clubs
  for select using (public.is_club_member(id));

-- club_settings: P1 읽기 · P2 쓰기
create policy club_settings_select_member on public.club_settings
  for select using (public.is_club_member(club_id));
create policy club_settings_insert_admin on public.club_settings
  for insert with check (public.is_club_admin(club_id));
create policy club_settings_update_admin on public.club_settings
  for update using (public.is_club_admin(club_id))
  with check (public.is_club_admin(club_id));
create policy club_settings_delete_admin on public.club_settings
  for delete using (public.is_club_admin(club_id));

-- invites: 회원 읽기 · P2 쓰기(운영진) + can_invite로 발급 제한은 RPC에서 (T-012)
create policy invites_select_member on public.invites
  for select using (public.is_club_member(club_id));
create policy invites_insert_admin on public.invites
  for insert with check (public.is_club_admin(club_id));
create policy invites_update_admin on public.invites
  for update using (public.is_club_admin(club_id))
  with check (public.is_club_admin(club_id));
create policy invites_delete_admin on public.invites
  for delete using (public.is_club_admin(club_id));

-- club_members: P9
create policy club_members_select on public.club_members
  for select using (
    user_id = auth.uid()
    or (public.is_club_member(club_id) and status = 'active')
    or public.is_club_admin(club_id)
  );
create policy club_members_update_own_display_name on public.club_members
  for update using (user_id = auth.uid() and status = 'active')
  with check (user_id = auth.uid() and status = 'active');

grant usage on schema public to anon, authenticated, service_role;
grant select on public.club_directory to anon, authenticated, service_role;
grant select on public.club_members_public to authenticated, service_role;
-- 클라이언트 RPC는 명시적 grant만. 기본 PUBLIC EXECUTE 제거.
alter default privileges in schema public
  revoke execute on functions from public, anon;
revoke execute on function public.set_updated_at() from public, anon, authenticated;
grant execute on function public.is_club_member(uuid) to authenticated, service_role;
grant execute on function public.is_club_admin(uuid) to authenticated, service_role;
grant execute on function public.can_invite(uuid) to authenticated, service_role;
grant execute on function public.can_pay_for_club(uuid) to authenticated, service_role;

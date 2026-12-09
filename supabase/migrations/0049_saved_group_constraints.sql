-- T-043: 저장된 골프 조편성 조건 (FR-B17) · saved_group_constraints

create table public.saved_group_constraints (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs on delete cascade,
  label text not null,
  constraint_def jsonb not null,
  active boolean not null default true,
  created_by uuid references public.profiles,
  created_at timestamptz not null default now()
);

create index saved_group_constraints_club_active_idx
  on public.saved_group_constraints (club_id, active, created_at desc);

alter table public.saved_group_constraints enable row level security;

-- P13: 회원 읽기, 쓰기는 RPC(운영진)
create policy saved_group_constraints_select on public.saved_group_constraints
  for select using (public.is_club_member(club_id));

revoke all on table public.saved_group_constraints from public, anon, authenticated;
grant select on table public.saved_group_constraints to authenticated;

create or replace function public.list_saved_group_constraints(p_club_id uuid)
returns setof public.saved_group_constraints
language sql
security definer
stable
set search_path = public
as $$
  select s.*
  from public.saved_group_constraints s
  where s.club_id = p_club_id
    and s.active = true
    and public.is_club_member(p_club_id);
$$;

create or replace function public.upsert_saved_group_constraint(p_item jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_club uuid := nullif(p_item->>'club_id', '')::uuid;
  v_id uuid := nullif(p_item->>'id', '')::uuid;
  v_label text := nullif(trim(coalesce(p_item->>'label', '')), '');
  v_def jsonb := p_item->'constraint_def';
  v_active boolean := coalesce((p_item->>'active')::boolean, true);
  v_type text;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if v_club is null or v_label is null or v_def is null or v_def = 'null'::jsonb then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(v_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  v_type := nullif(v_def->>'type', '');
  if v_type is null or v_type not in ('same', 'diff', 'fixed_group', 'captain') then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  if v_id is null then
    insert into public.saved_group_constraints (club_id, label, constraint_def, active, created_by)
    values (v_club, v_label, v_def, v_active, v_uid)
    returning id into v_id;
  else
    update public.saved_group_constraints
    set label = v_label,
        constraint_def = v_def,
        active = v_active
    where id = v_id and club_id = v_club;
    if not found then
      raise exception 'NOT_FOUND' using errcode = 'P0001';
    end if;
  end if;
  return v_id;
end;
$$;

create or replace function public.delete_saved_group_constraint(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.saved_group_constraints%rowtype;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  select * into v_row from public.saved_group_constraints where id = p_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(v_row.club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  update public.saved_group_constraints set active = false where id = p_id;
end;
$$;

revoke all on function public.list_saved_group_constraints(uuid) from public, anon, authenticated;
revoke all on function public.upsert_saved_group_constraint(jsonb) from public, anon, authenticated;
revoke all on function public.delete_saved_group_constraint(uuid) from public, anon, authenticated;
grant execute on function public.list_saved_group_constraints(uuid) to authenticated;
grant execute on function public.upsert_saved_group_constraint(jsonb) to authenticated;
grant execute on function public.delete_saved_group_constraint(uuid) to authenticated;

-- merge_member_reference_targets: saved_group_constraints.created_by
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
    ('profiles', 'merged_into'),
    ('events', 'created_by'),
    ('event_facilitators', 'user_id'),
    ('event_rsvps', 'user_id'),
    ('attendance', 'user_id'),
    ('attendance', 'checked_by'),
    ('no_shows', 'user_id'),
    ('notices', 'created_by'),
    ('notice_reads', 'user_id'),
    ('push_tokens', 'user_id'),
    ('notification_prefs', 'user_id'),
    ('notifications', 'user_id'),
    ('dues_items', 'created_by'),
    ('dues_payments', 'user_id'),
    ('dues_payments', 'marked_by'),
    ('sponsorships', 'sponsor_user_id'),
    ('sponsorships', 'recorded_by'),
    ('team_sheets', 'created_by'),
    ('team_sheets', 'updated_by'),
    ('team_slots', 'user_id'),
    ('matches', 'entered_by'),
    ('match_participants', 'user_id'),
    ('match_confirmations', 'user_id'),
    ('match_disputes', 'opened_by'),
    ('match_disputes', 'resolved_by'),
    ('player_ratings', 'user_id'),
    ('golf_scores', 'user_id'),
    ('saved_group_constraints', 'created_by')
$$;
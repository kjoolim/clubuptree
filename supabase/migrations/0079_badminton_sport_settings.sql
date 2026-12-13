-- T-130: 배드민턴 종목·설정·급수 (FR-I01·I02, 04 §6-3)
-- sport_code 확장, club_settings bm_*, member_grades(RLS·RPC), update_club_settings allow-list
-- 게임판 테이블(play_sessions 등)은 T-132

-- 종목 추가 (PG 15: 같은 트랜잭션에서 사용 가능)
alter type public.sport_code add value if not exists 'badminton';

alter table public.club_settings
  add column if not exists bm_formats jsonb not null default
    '[{"id":"25x1","label":"25점 1게임","points":25,"games_to_win":1,"deuce_cap":30},
      {"id":"21x3","label":"21점 3게임","points":21,"games_to_win":2,"deuce_cap":30}]'::jsonb,
  add column if not exists bm_grades text[] not null default '{S,A,B,C,D,초심,입문}'::text[],
  add column if not exists bm_rules jsonb not null default
    '{"queue_modes":["solo","pair","four"],"max_grade_gap":1,"max_consecutive":2,
      "call_timeout_min":3,"game_overtime_min":25,"auto_close_hours":2,"require_score":false}'::jsonb;

alter table public.club_settings
  drop constraint if exists club_settings_bm_grades_len;
alter table public.club_settings
  add constraint club_settings_bm_grades_len
  check (cardinality(bm_grades) between 1 and 20);

-- 회원 급수 (클럽별). 성별은 member_private.gender (FR-I02)
create table if not exists public.member_grades (
  club_id uuid not null references public.clubs on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  grade text not null,
  region_note text,
  updated_by uuid references public.profiles,
  updated_at timestamptz not null default now(),
  primary key (club_id, user_id),
  constraint member_grades_region_note_len check (
    region_note is null or char_length(region_note) between 1 and 40
  )
);

alter table public.member_grades enable row level security;

drop policy if exists member_grades_select on public.member_grades;
-- P13 유사: 클럽 회원 읽기, 쓰기는 RPC
create policy member_grades_select on public.member_grades
  for select using (public.is_club_member(club_id));

revoke all on table public.member_grades from public, anon, authenticated;
grant select on table public.member_grades to authenticated;

-- ── bm_formats / bm_grades / bm_rules 검증 헬퍼 ──

create or replace function public._bm_validate_formats(p jsonb)
returns boolean
language plpgsql
immutable
as $$
declare
  e jsonb;
  v_id text;
  v_label text;
  v_points numeric;
  v_games numeric;
  v_cap numeric;
  v_ids text[] := '{}';
begin
  if p is null or jsonb_typeof(p) <> 'array'
     or jsonb_array_length(p) < 1 or jsonb_array_length(p) > 10 then
    return false;
  end if;
  for e in select value from jsonb_array_elements(p) loop
    if jsonb_typeof(e) <> 'object' then return false; end if;
    v_id := nullif(btrim(e->>'id'), '');
    v_label := nullif(btrim(e->>'label'), '');
    if v_id is null or char_length(v_id) > 32 then return false; end if;
    if v_label is null or char_length(v_label) > 40 then return false; end if;
    if v_id = any (v_ids) then return false; end if;
    v_ids := array_append(v_ids, v_id);
    if jsonb_typeof(e->'points') <> 'number'
       or jsonb_typeof(e->'games_to_win') <> 'number' then
      return false;
    end if;
    v_points := (e->>'points')::numeric;
    v_games := (e->>'games_to_win')::numeric;
    if v_points <> trunc(v_points) or v_games <> trunc(v_games) then return false; end if;
    if v_points not between 1 and 99 or v_games not between 1 and 5 then return false; end if;
    if e ? 'deuce_cap' and e->'deuce_cap' is not null and e->>'deuce_cap' <> 'null' then
      if jsonb_typeof(e->'deuce_cap') <> 'number' then return false; end if;
      v_cap := (e->>'deuce_cap')::numeric;
      if v_cap <> trunc(v_cap) or v_cap not between v_points and 99 then return false; end if;
    end if;
  end loop;
  return true;
end;
$$;

create or replace function public._bm_validate_grades(p text[])
returns boolean
language sql
immutable
as $$
  select p is not null
    and cardinality(p) between 1 and 20
    and not exists (
      select 1 from unnest(p) with ordinality as t(g, n)
      where nullif(btrim(g), '') is null or char_length(btrim(g)) > 20
    )
    and (
      select count(distinct btrim(g)) from unnest(p) as g
    ) = cardinality(p);
$$;

create or replace function public._bm_validate_rules(p jsonb)
returns boolean
language plpgsql
immutable
as $$
declare
  modes jsonb;
  m text;
  allowed text[] := array['solo','pair','four'];
begin
  if p is null or jsonb_typeof(p) <> 'object' then return false; end if;
  modes := p->'queue_modes';
  if jsonb_typeof(modes) <> 'array'
     or jsonb_array_length(modes) < 1 or jsonb_array_length(modes) > 3 then
    return false;
  end if;
  for m in select jsonb_array_elements_text(modes) loop
    if not (m = any (allowed)) then return false; end if;
  end loop;
  if (select count(distinct x) from jsonb_array_elements_text(modes) x)
       <> jsonb_array_length(modes) then
    return false;
  end if;
  if jsonb_typeof(p->'max_grade_gap') <> 'number'
     or (p->>'max_grade_gap')::numeric <> trunc((p->>'max_grade_gap')::numeric)
     or (p->>'max_grade_gap')::int not between 0 and 10 then
    return false;
  end if;
  if jsonb_typeof(p->'max_consecutive') <> 'number'
     or (p->>'max_consecutive')::numeric <> trunc((p->>'max_consecutive')::numeric)
     or (p->>'max_consecutive')::int not between 1 and 10 then
    return false;
  end if;
  if jsonb_typeof(p->'call_timeout_min') <> 'number'
     or (p->>'call_timeout_min')::numeric <> trunc((p->>'call_timeout_min')::numeric)
     or (p->>'call_timeout_min')::int not between 1 and 30 then
    return false;
  end if;
  if jsonb_typeof(p->'game_overtime_min') <> 'number'
     or (p->>'game_overtime_min')::numeric <> trunc((p->>'game_overtime_min')::numeric)
     or (p->>'game_overtime_min')::int not between 5 and 120 then
    return false;
  end if;
  if jsonb_typeof(p->'auto_close_hours') <> 'number'
     or (p->>'auto_close_hours')::numeric <> trunc((p->>'auto_close_hours')::numeric)
     or (p->>'auto_close_hours')::int not between 1 and 24 then
    return false;
  end if;
  if jsonb_typeof(p->'require_score') <> 'boolean' then return false; end if;
  return true;
end;
$$;

revoke all on function public._bm_validate_formats(jsonb) from public, anon, authenticated;
revoke all on function public._bm_validate_grades(text[]) from public, anon, authenticated;
revoke all on function public._bm_validate_rules(jsonb) from public, anon, authenticated;

-- update_club_settings: bm_* allow-list (0056 이후 전체 교체)
create or replace function public.update_club_settings(p_club_id uuid, p_patch jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.club_settings%rowtype;
  v_key text;
  v_allowed text[] := array[
    'join_mode','invite_policy','require_real_name','visibility','public_slug',
    'auto_confirm_hours','team_making_policy','jokgu_players','jokgu_sets_to_win',
    'jokgu_points_per_set','jokgu_deuce_cap','operation_mode','readonly_share',
    'golf_tee_interval_min','golf_split_min_groups','golf_course_labels',
    'bm_formats','bm_grades','bm_rules'
  ];
  v_interval int;
  v_split int;
  v_labels text[];
  v_formats jsonb;
  v_grades text[];
  v_rules jsonb;
begin
  if not public.is_club_admin(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  for v_key in select jsonb_object_keys(p_patch) loop
    if not (v_key = any (v_allowed)) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end loop;

  if p_patch ? 'golf_tee_interval_min' then
    if jsonb_typeof(p_patch->'golf_tee_interval_min') <> 'number' then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    v_interval := (p_patch->>'golf_tee_interval_min')::numeric;
    if v_interval::numeric <> (p_patch->>'golf_tee_interval_min')::numeric
       or v_interval not between 5 and 15 then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end if;

  if p_patch ? 'golf_split_min_groups' then
    if jsonb_typeof(p_patch->'golf_split_min_groups') <> 'number' then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    v_split := (p_patch->>'golf_split_min_groups')::numeric;
    if v_split::numeric <> (p_patch->>'golf_split_min_groups')::numeric
       or v_split not between 2 and 30 then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end if;

  if p_patch ? 'golf_course_labels' then
    if jsonb_typeof(p_patch->'golf_course_labels') <> 'array'
       or jsonb_array_length(p_patch->'golf_course_labels') <> 2
       or exists (
         select 1 from jsonb_array_elements(p_patch->'golf_course_labels') e
         where jsonb_typeof(e) <> 'string'
       ) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    v_labels := array(
      select btrim(x) from jsonb_array_elements_text(p_patch->'golf_course_labels') with ordinality as t(x, n)
      order by n
    );
    if char_length(v_labels[1]) not between 1 and 20 or char_length(v_labels[2]) not between 1 and 20 then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end if;

  if p_patch ? 'bm_formats' then
    v_formats := p_patch->'bm_formats';
    if not public._bm_validate_formats(v_formats) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    -- label trim
    v_formats := (
      select jsonb_agg(
        jsonb_build_object(
          'id', btrim(e->>'id'),
          'label', btrim(e->>'label'),
          'points', (e->>'points')::int,
          'games_to_win', (e->>'games_to_win')::int,
          'deuce_cap', case
            when e ? 'deuce_cap' and e->'deuce_cap' is not null and jsonb_typeof(e->'deuce_cap') = 'number'
              then (e->>'deuce_cap')::int
            else null
          end
        )
        order by ord
      )
      from jsonb_array_elements(v_formats) with ordinality as t(e, ord)
    );
  end if;

  if p_patch ? 'bm_grades' then
    if jsonb_typeof(p_patch->'bm_grades') <> 'array' then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    v_grades := array(
      select btrim(x) from jsonb_array_elements_text(p_patch->'bm_grades') with ordinality as t(x, n)
      order by n
    );
    if not public._bm_validate_grades(v_grades) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    -- 회원에게 이미 지정된 급수를 목록에서 빼지 않는다
    if exists (
      select 1 from public.member_grades mg
      where mg.club_id = p_club_id
        and not (mg.grade = any (v_grades))
    ) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end if;

  if p_patch ? 'bm_rules' then
    v_rules := p_patch->'bm_rules';
    if not public._bm_validate_rules(v_rules) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end if;

  update public.club_settings s
  set
    join_mode = coalesce(p_patch->>'join_mode', s.join_mode),
    invite_policy = coalesce(p_patch->>'invite_policy', s.invite_policy),
    require_real_name = coalesce((p_patch->>'require_real_name')::boolean, s.require_real_name),
    visibility = coalesce(p_patch->>'visibility', s.visibility),
    public_slug = case when p_patch ? 'public_slug' then nullif(p_patch->>'public_slug','') else s.public_slug end,
    auto_confirm_hours = coalesce((p_patch->>'auto_confirm_hours')::int, s.auto_confirm_hours),
    team_making_policy = coalesce((p_patch->>'team_making_policy')::public.team_policy, s.team_making_policy),
    jokgu_players = coalesce((p_patch->>'jokgu_players')::int, s.jokgu_players),
    jokgu_sets_to_win = coalesce((p_patch->>'jokgu_sets_to_win')::int, s.jokgu_sets_to_win),
    jokgu_points_per_set = coalesce((p_patch->>'jokgu_points_per_set')::int, s.jokgu_points_per_set),
    jokgu_deuce_cap = case when p_patch ? 'jokgu_deuce_cap' then (p_patch->>'jokgu_deuce_cap')::int else s.jokgu_deuce_cap end,
    operation_mode = coalesce(p_patch->>'operation_mode', s.operation_mode),
    readonly_share = coalesce(p_patch->>'readonly_share', s.readonly_share),
    golf_tee_interval_min = coalesce(v_interval::smallint, s.golf_tee_interval_min),
    golf_split_min_groups = coalesce(v_split::smallint, s.golf_split_min_groups),
    golf_course_labels = coalesce(v_labels, s.golf_course_labels),
    bm_formats = coalesce(v_formats, s.bm_formats),
    bm_grades = coalesce(v_grades, s.bm_grades),
    bm_rules = coalesce(v_rules, s.bm_rules),
    updated_at = now()
  where s.club_id = p_club_id
  returning * into v_row;

  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;

  insert into public.audit_logs (club_id, actor_id, action, target, after)
  values (p_club_id, auth.uid(), 'settings.update', p_club_id::text, p_patch);

  return to_jsonb(v_row);
end;
$$;

revoke all on function public.update_club_settings(uuid, jsonb) from public, anon;
grant execute on function public.update_club_settings(uuid, jsonb) to authenticated;

-- 회원 급수 지정 (운영진). p_grade null이면 삭제
create or replace function public.set_member_grade(
  p_club_id uuid,
  p_user_id uuid,
  p_grade text,
  p_region_note text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_grade text;
  v_note text;
  v_allowed text[];
begin
  if v_uid is null then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from public.club_members m
    where m.club_id = p_club_id and m.user_id = p_user_id and m.status = 'active'
  ) then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;

  if p_grade is null or btrim(p_grade) = '' then
    delete from public.member_grades
    where club_id = p_club_id and user_id = p_user_id;
    return;
  end if;

  v_grade := btrim(p_grade);
  select bm_grades into v_allowed from public.club_settings where club_id = p_club_id;
  if v_allowed is null or not (v_grade = any (v_allowed)) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  if p_region_note is null or btrim(p_region_note) = '' then
    v_note := null;
  else
    v_note := btrim(p_region_note);
    if char_length(v_note) > 40 then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end if;

  insert into public.member_grades (club_id, user_id, grade, region_note, updated_by, updated_at)
  values (p_club_id, p_user_id, v_grade, v_note, v_uid, now())
  on conflict (club_id, user_id) do update
    set grade = excluded.grade,
        region_note = excluded.region_note,
        updated_by = v_uid,
        updated_at = now();
end;
$$;

revoke all on function public.set_member_grade(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.set_member_grade(uuid, uuid, text, text) to authenticated;

-- 종목 잠금: 급수가 있으면 배드민턴 전용 데이터로 본다
create or replace function public.is_club_sport_locked(p_club_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if not public.is_club_member(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  return exists (select 1 from public.matches m where m.club_id = p_club_id)
    or exists (select 1 from public.handicap_policies h where h.club_id = p_club_id)
    or exists (select 1 from public.member_fixed_handicaps f where f.club_id = p_club_id)
    or exists (select 1 from public.saved_group_constraints s where s.club_id = p_club_id)
    or exists (select 1 from public.team_sheets t where t.club_id = p_club_id)
    or exists (
      select 1 from public.award_types a
      where a.club_id = p_club_id and a.sport is not null
    )
    or exists (
      select 1 from public.events e
      where e.club_id = p_club_id
        and (e.round_kind is not null or e.handicap_policy_id is not null)
    )
    or exists (select 1 from public.member_grades g where g.club_id = p_club_id);
end;
$$;

revoke all on function public.is_club_sport_locked(uuid) from public, anon, authenticated;
grant execute on function public.is_club_sport_locked(uuid) to authenticated;

-- 명부 병합 대상에 member_grades 추가 (0077 기반)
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
    ('saved_group_constraints', 'created_by'),
    ('handicap_policies', 'updated_by'),
    ('member_fixed_handicaps', 'user_id'),
    ('member_fixed_handicaps', 'set_by'),
    ('handicap_snapshots', 'user_id'),
    ('handicap_snapshots', 'overridden_by'),
    ('award_grants', 'user_id'),
    ('award_grants', 'granted_by'),
    ('event_series', 'created_by'),
    ('golf_venues', 'created_by'),
    ('golf_venue_courses', 'created_by'),
    ('golf_course_suggestions', 'created_by'),
    ('account_deletions', 'user_id'),
    ('account_export_events', 'user_id'),
    ('member_grades', 'user_id'),
    ('member_grades', 'updated_by')
$$;
revoke execute on function public.merge_member_reference_targets() from public, anon, authenticated;

create or replace function public.merge_member_composite_key_targets()
returns table(table_name text, column_name text)
language sql
immutable
as $$
  values
    ('club_members', 'user_id'),
    ('term_officers', 'user_id'),
    ('member_private', 'user_id'),
    ('event_facilitators', 'user_id'),
    ('event_rsvps', 'user_id'),
    ('attendance', 'user_id'),
    ('no_shows', 'user_id'),
    ('notice_reads', 'user_id'),
    ('notification_prefs', 'user_id'),
    ('dues_payments', 'user_id'),
    ('profiles', 'merged_into'),
    ('team_slots', 'user_id'),
    ('match_participants', 'user_id'),
    ('match_confirmations', 'user_id'),
    ('player_ratings', 'user_id'),
    ('golf_scores', 'user_id'),
    ('member_fixed_handicaps', 'user_id'),
    ('handicap_snapshots', 'user_id'),
    ('account_deletions', 'user_id'),
    ('member_grades', 'user_id')
$$;
revoke execute on function public.merge_member_composite_key_targets() from public, anon, authenticated;

-- 명부 병합 본문에 member_grades 추가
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

  for r in select * from public.merge_member_reference_targets() loop
    if r.table_name = 'club_members' and r.column_name = 'user_id' then
      update public.club_members f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.club_members t where t.club_id = f.club_id and t.user_id = p_to);
      delete from public.club_members where user_id = p_from;
    elsif r.table_name = 'term_officers' and r.column_name = 'user_id' then
      update public.term_officers f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.term_officers t where t.term_id = f.term_id and t.user_id = p_to);
      delete from public.term_officers where user_id = p_from;
    elsif r.table_name = 'member_private' and r.column_name = 'user_id' then
      update public.member_private f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.member_private t where t.club_id = f.club_id and t.user_id = p_to);
      delete from public.member_private where user_id = p_from;
    elsif r.table_name = 'member_fixed_handicaps' and r.column_name = 'user_id' then
      update public.member_fixed_handicaps f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.member_fixed_handicaps t where t.club_id = f.club_id and t.user_id = p_to);
      delete from public.member_fixed_handicaps where user_id = p_from;
    elsif r.table_name = 'member_grades' and r.column_name = 'user_id' then
      update public.member_grades f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.member_grades t where t.club_id = f.club_id and t.user_id = p_to);
      delete from public.member_grades where user_id = p_from;
    elsif r.table_name = 'handicap_snapshots' and r.column_name = 'user_id' then
      update public.handicap_snapshots f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.handicap_snapshots t where t.event_id = f.event_id and t.user_id = p_to);
      delete from public.handicap_snapshots where user_id = p_from;
    elsif r.table_name = 'award_grants' and r.column_name = 'user_id' then
      update public.award_grants f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.award_grants t
        where t.event_id is not distinct from f.event_id
          and t.award_type_id = f.award_type_id
          and t.user_id = p_to
          and t.status = 'granted');
      delete from public.award_grants where user_id = p_from;
    elsif r.table_name = 'event_facilitators' and r.column_name = 'user_id' then
      update public.event_facilitators f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.event_facilitators t where t.event_id = f.event_id and t.user_id = p_to);
      delete from public.event_facilitators where user_id = p_from;
    elsif r.table_name = 'event_rsvps' and r.column_name = 'user_id' then
      update public.event_rsvps f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.event_rsvps t where t.event_id = f.event_id and t.user_id = p_to);
      delete from public.event_rsvps where user_id = p_from;
    elsif r.table_name = 'attendance' and r.column_name = 'user_id' then
      update public.attendance f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.attendance t where t.event_id = f.event_id and t.user_id = p_to);
      delete from public.attendance where user_id = p_from;
    elsif r.table_name = 'no_shows' and r.column_name = 'user_id' then
      update public.no_shows f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.no_shows t where t.event_id = f.event_id and t.user_id = p_to);
      delete from public.no_shows where user_id = p_from;
    elsif r.table_name = 'notice_reads' and r.column_name = 'user_id' then
      update public.notice_reads f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.notice_reads t where t.notice_id = f.notice_id and t.user_id = p_to);
      delete from public.notice_reads where user_id = p_from;
    elsif r.table_name = 'notification_prefs' and r.column_name = 'user_id' then
      delete from public.notification_prefs where user_id = p_from
        and exists (select 1 from public.notification_prefs t where t.user_id = p_to);
      update public.notification_prefs set user_id = p_to where user_id = p_from;
    elsif r.table_name = 'dues_payments' and r.column_name = 'user_id' then
      update public.dues_payments t
      set paid = (t.paid or f.paid),
          paid_at = case
            when (t.paid or f.paid) and not (t.paid and f.paid) then
              case when f.paid then f.paid_at else t.paid_at end
            when t.paid and f.paid then coalesce(t.paid_at, f.paid_at)
            else null end,
          memo = case when f.paid and not t.paid then f.memo when t.paid then t.memo else coalesce(t.memo, f.memo) end,
          marked_by = case when f.paid and not t.paid then f.marked_by when t.paid then t.marked_by else coalesce(t.marked_by, f.marked_by) end
      from public.dues_payments f
      where f.user_id = p_from and t.user_id = p_to and t.item_id = f.item_id;
      delete from public.dues_payments f using public.dues_payments t
      where f.user_id = p_from and t.user_id = p_to and t.item_id = f.item_id;
      update public.dues_payments set user_id = p_to where user_id = p_from;
    elsif r.table_name = 'team_slots' and r.column_name = 'user_id' then
      update public.team_slots f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.team_slots t where t.sheet_id = f.sheet_id and t.user_id = p_to);
      delete from public.team_slots where user_id = p_from;
    elsif r.table_name = 'match_participants' and r.column_name = 'user_id' then
      update public.match_participants f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.match_participants t where t.match_id = f.match_id and t.user_id = p_to);
      delete from public.match_participants where user_id = p_from;
    elsif r.table_name = 'golf_scores' and r.column_name = 'user_id' then
      update public.golf_scores f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.golf_scores t where t.match_id = f.match_id and t.user_id = p_to);
      delete from public.golf_scores where user_id = p_from;
    elsif r.table_name = 'match_confirmations' and r.column_name = 'user_id' then
      update public.match_confirmations f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.match_confirmations t where t.match_id = f.match_id and t.user_id = p_to);
      delete from public.match_confirmations where user_id = p_from;
    elsif r.table_name = 'player_ratings' and r.column_name = 'user_id' then
      delete from public.player_ratings f
      where f.user_id = p_from
        and exists (
          select 1 from public.player_ratings t
          where t.club_id = f.club_id and t.user_id = p_to and t.metric = f.metric
        );
      update public.player_ratings set user_id = p_to where user_id = p_from;
    elsif r.table_name = 'profiles' and r.column_name = 'merged_into' then
      update public.profiles set merged_into = p_to where merged_into = p_from;
    elsif r.table_name = 'account_deletions' and r.column_name = 'user_id' then
      delete from public.account_deletions where user_id = p_from
        and exists (select 1 from public.account_deletions t where t.user_id = p_to);
      update public.account_deletions set user_id = p_to where user_id = p_from;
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

revoke execute on function public.merge_member_references(uuid, uuid) from public, anon, authenticated;
grant execute on function public.merge_member_references(uuid, uuid) to service_role;

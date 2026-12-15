-- CLU-183: 회원 스코어 사진 입력 (member scorecard OCR)
-- migration 0108 (main 0107+1). 열린 마이그레이션 PR 없음.

-- ── 1. 클럽 설정 토글 ───────────────────────────────────────────
alter table public.club_settings
  add column if not exists member_scorecard_ocr_enabled boolean not null default true;

comment on column public.club_settings.member_scorecard_ocr_enabled is
  '회원 스코어카드 사진 인식 허용. 운영진만 update_club_settings로 변경.';

-- ── 2. 회원별 일일 사용량 ───────────────────────────────────────
create table public.member_scorecard_ocr_usage (
  club_id uuid not null references public.clubs on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  usage_date date not null,
  count int not null default 0 check (count >= 0),
  updated_at timestamptz not null default now(),
  primary key (club_id, user_id, usage_date)
);

comment on table public.member_scorecard_ocr_usage is
  '회원 스코어 OCR 호출 횟수(클럽·회원·UTC 일자). 1인 3회·클럽 합산 60회.';

create index member_scorecard_ocr_usage_club_day_idx
  on public.member_scorecard_ocr_usage (club_id, usage_date);

create trigger member_scorecard_ocr_usage_set_updated_at
before update on public.member_scorecard_ocr_usage
for each row execute function public.set_updated_at();

alter table public.member_scorecard_ocr_usage enable row level security;

revoke all on table public.member_scorecard_ocr_usage from public, anon, authenticated;
grant select, insert, update on table public.member_scorecard_ocr_usage to service_role;

-- ── 3. 스코어 입력 기록 로그 ─────────────────────────────────────
create table public.golf_score_entry_logs (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs on delete cascade,
  match_id uuid not null references public.matches on delete cascade,
  target_user_id uuid not null references public.profiles on delete cascade,
  entered_by uuid not null references public.profiles on delete cascade,
  before_gross int,
  after_gross int,
  before_holes int[],
  after_holes int[],
  created_at timestamptz not null default now()
);

comment on table public.golf_score_entry_logs is
  '골프 스코어 입력·수정 기록. 본인·운영진만 SELECT. 쓰기는 edit_golf_scores.';

create index golf_score_entry_logs_match_target_idx
  on public.golf_score_entry_logs (match_id, target_user_id, created_at desc);

alter table public.golf_score_entry_logs enable row level security;

revoke all on table public.golf_score_entry_logs from public, anon, authenticated;
grant select on table public.golf_score_entry_logs to authenticated;
grant select, insert on table public.golf_score_entry_logs to service_role;

create policy golf_score_entry_logs_select on public.golf_score_entry_logs
  for select to authenticated
  using (
    target_user_id = auth.uid()
    or public.is_club_admin(club_id)
  );

-- ── 4. update_club_settings: 토글 허용 ──────────────────────────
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
    'join_mode','invite_policy','require_real_name','require_bylaw_consent','visibility','public_slug',
    'auto_confirm_hours','team_making_policy','jokgu_players','jokgu_sets_to_win',
    'jokgu_points_per_set','jokgu_deuce_cap','operation_mode','readonly_share',
    'golf_tee_interval_min','golf_split_min_groups','golf_course_labels','golf_gender_mix_default',
    'bm_formats','bm_grades','bm_rules',
    'group_reveal_default','group_makers','match_chair_ids',
    'member_scorecard_ocr_enabled'
  ];
  v_interval int;
  v_split int;
  v_labels text[];
  v_formats jsonb;
  v_grades text[];
  v_rules jsonb;
  v_makers uuid[];
  v_chairs uuid[];
  v_reveal public.group_reveal_mode;
  v_gender_mix text;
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

  if p_patch ? 'group_reveal_default' then
    begin
      v_reveal := (p_patch->>'group_reveal_default')::public.group_reveal_mode;
    exception
      when invalid_text_representation then
        raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end;
  end if;

  if p_patch ? 'group_makers' then
    if jsonb_typeof(p_patch->'group_makers') <> 'array' then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    begin
      v_makers := array(
        select distinct x::uuid
        from jsonb_array_elements_text(p_patch->'group_makers') as t(x)
      );
    exception
      when invalid_text_representation then
        raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end;
    if cardinality(v_makers) > 200 then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    if exists (
      select 1 from unnest(v_makers) as u
      where not exists (
        select 1 from public.club_members m
        where m.club_id = p_club_id and m.user_id = u and m.status = 'active'
      )
    ) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end if;

  if p_patch ? 'golf_gender_mix_default' then
    if jsonb_typeof(p_patch->'golf_gender_mix_default') <> 'string' then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    v_gender_mix := p_patch->>'golf_gender_mix_default';
    if v_gender_mix not in ('any', 'same', 'mixed') then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end if;

  if p_patch ? 'match_chair_ids' then
    if jsonb_typeof(p_patch->'match_chair_ids') <> 'array' then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    begin
      v_chairs := array(
        select distinct x::uuid
        from jsonb_array_elements_text(p_patch->'match_chair_ids') as t(x)
      );
    exception
      when invalid_text_representation then
        raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end;
    if cardinality(v_chairs) > 20 then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    if exists (
      select 1 from unnest(v_chairs) as u
      where not exists (
        select 1 from public.club_members m
        where m.club_id = p_club_id and m.user_id = u and m.status = 'active'
      )
    ) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end if;

  if p_patch ? 'member_scorecard_ocr_enabled' then
    if jsonb_typeof(p_patch->'member_scorecard_ocr_enabled') <> 'boolean' then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end if;

  update public.club_settings s
  set
    join_mode = coalesce(p_patch->>'join_mode', s.join_mode),
    invite_policy = coalesce(p_patch->>'invite_policy', s.invite_policy),
    require_real_name = coalesce((p_patch->>'require_real_name')::boolean, s.require_real_name),
    require_bylaw_consent = coalesce((p_patch->>'require_bylaw_consent')::boolean, s.require_bylaw_consent),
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
    golf_gender_mix_default = coalesce(v_gender_mix, s.golf_gender_mix_default),
    bm_formats = coalesce(v_formats, s.bm_formats),
    bm_grades = coalesce(v_grades, s.bm_grades),
    bm_rules = coalesce(v_rules, s.bm_rules),
    group_reveal_default = coalesce(v_reveal, s.group_reveal_default),
    group_makers = coalesce(v_makers, s.group_makers),
    member_scorecard_ocr_enabled = coalesce(
      (p_patch->>'member_scorecard_ocr_enabled')::boolean,
      s.member_scorecard_ocr_enabled
    ),
    updated_at = now()
  where s.club_id = p_club_id
  returning * into v_row;

  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;

  if p_patch ? 'match_chair_ids' then
    update public.club_members m
    set match_chair = (m.user_id = any (v_chairs))
    where m.club_id = p_club_id;
  end if;

  insert into public.audit_logs (club_id, actor_id, action, target, after)
  values (p_club_id, auth.uid(), 'settings.update', p_club_id::text, p_patch);

  return to_jsonb(v_row);
end;
$$;

revoke all on function public.update_club_settings(uuid, jsonb) from public, anon;
grant execute on function public.update_club_settings(uuid, jsonb) to authenticated;

-- ── 5. 같은 조 참석자 목록 ──────────────────────────────────────
create or replace function public.list_member_ocr_group(p_event_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_club uuid;
  v_enabled boolean;
  v_team int;
  v_sheet uuid;
  v_attendees jsonb;
begin
  if v_uid is null then
    raise exception 'UNAUTHORIZED' using errcode = 'P0001';
  end if;
  if p_event_id is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select e.club_id into v_club from public.events e where e.id = p_event_id;
  if v_club is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_member(v_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  select s.member_scorecard_ocr_enabled into v_enabled
  from public.club_settings s where s.club_id = v_club;
  if not coalesce(v_enabled, false) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  if not exists (
    select 1 from public.event_rsvps r
    where r.event_id = p_event_id and r.user_id = v_uid and r.status = 'going'
  ) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  select ts.id into v_sheet
  from public.team_sheets ts
  where ts.event_id = p_event_id
  order by ts.updated_at desc nulls last, ts.created_at desc
  limit 1;

  if v_sheet is not null then
    select sl.team_no into v_team
    from public.team_slots sl
    where sl.sheet_id = v_sheet and sl.user_id = v_uid;

    if v_team is not null then
      select coalesce(jsonb_agg(jsonb_build_object(
        'user_id', sl.user_id,
        'name', coalesce(nullif(btrim(p.nickname), ''), '회원')
      ) order by sl.team_no, p.nickname), '[]'::jsonb)
      into v_attendees
      from public.team_slots sl
      join public.profiles p on p.id = sl.user_id
      join public.event_rsvps r
        on r.event_id = p_event_id and r.user_id = sl.user_id and r.status = 'going'
      where sl.sheet_id = v_sheet and sl.team_no = v_team;
    end if;
  end if;

  if v_attendees is null or jsonb_array_length(v_attendees) = 0 then
    select jsonb_build_array(jsonb_build_object(
      'user_id', v_uid,
      'name', coalesce(nullif(btrim(p.nickname), ''), '회원')
    ))
    into v_attendees
    from public.profiles p where p.id = v_uid;
  end if;

  return jsonb_build_object(
    'club_id', v_club,
    'enabled', true,
    'attendees', v_attendees
  );
end;
$$;

comment on function public.list_member_ocr_group(uuid) is
  '회원 OCR용 같은 조 참석자. 설정·참석(going) 필수.';

revoke all on function public.list_member_ocr_group(uuid) from public, anon, authenticated;
grant execute on function public.list_member_ocr_group(uuid) to authenticated;

-- ── 6. 회원 OCR 한도 소비 ───────────────────────────────────────
create or replace function public.consume_member_scorecard_ocr_quota(
  p_club_id uuid,
  p_event_id uuid,
  p_limit int default 3
)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_day date := (timezone('utc', now()))::date;
  v_club_limit int := 60;
  v_enabled boolean;
  v_event_club uuid;
  v_count int;
  v_club_sum int;
begin
  if v_uid is null then
    raise exception 'UNAUTHORIZED' using errcode = 'P0001';
  end if;
  if p_club_id is null or p_event_id is null or p_limit is null or p_limit < 1 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select e.club_id into v_event_club from public.events e where e.id = p_event_id;
  if v_event_club is null or v_event_club is distinct from p_club_id then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;

  if not exists (
    select 1 from public.club_members m
    where m.club_id = p_club_id and m.user_id = v_uid and m.status = 'active'
  ) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  select s.member_scorecard_ocr_enabled into v_enabled
  from public.club_settings s where s.club_id = p_club_id;
  if not coalesce(v_enabled, false) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  if not exists (
    select 1 from public.event_rsvps r
    where r.event_id = p_event_id and r.user_id = v_uid and r.status = 'going'
  ) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_club_id::text || ':' || v_day::text, 0));

  select coalesce(sum(u.count), 0) into v_club_sum
  from public.member_scorecard_ocr_usage u
  where u.club_id = p_club_id and u.usage_date = v_day;

  if v_club_sum >= v_club_limit then
    raise exception 'RATE_LIMITED' using errcode = 'P0001';
  end if;

  insert into public.member_scorecard_ocr_usage (club_id, user_id, usage_date, count)
  values (p_club_id, v_uid, v_day, 1)
  on conflict (club_id, user_id, usage_date) do update
    set count = public.member_scorecard_ocr_usage.count + 1,
        updated_at = now()
  where public.member_scorecard_ocr_usage.count < p_limit
  returning count into v_count;

  if v_count is null then
    raise exception 'RATE_LIMITED' using errcode = 'P0001';
  end if;

  return greatest(p_limit - v_count, 0);
end;
$$;

comment on function public.consume_member_scorecard_ocr_quota(uuid, uuid, int) is
  '회원 OCR 한도. 1인 p_limit(기본 3)·클럽 합산 60/일. 참석·설정 필수.';

revoke all on function public.consume_member_scorecard_ocr_quota(uuid, uuid, int)
  from public, anon, authenticated;
grant execute on function public.consume_member_scorecard_ocr_quota(uuid, uuid, int)
  to authenticated;

-- ── 7. 내 스코어 입력 로그 조회 ─────────────────────────────────
create or replace function public.list_my_golf_score_entry_logs(p_match_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_club uuid;
  v_rows jsonb;
begin
  if v_uid is null then
    raise exception 'UNAUTHORIZED' using errcode = 'P0001';
  end if;
  if p_match_id is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select m.club_id into v_club from public.matches m where m.id = p_match_id;
  if v_club is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;

  if not (
    public.is_club_admin(v_club)
    or exists (
      select 1 from public.golf_score_entry_logs l
      where l.match_id = p_match_id and l.target_user_id = v_uid
    )
    or exists (
      select 1 from public.match_participants mp
      where mp.match_id = p_match_id and mp.user_id = v_uid
    )
  ) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', l.id,
    'target_user_id', l.target_user_id,
    'entered_by', l.entered_by,
    'entered_by_name', coalesce(nullif(btrim(p.nickname), ''), '회원'),
    'before_gross', l.before_gross,
    'after_gross', l.after_gross,
    'created_at', l.created_at
  ) order by l.created_at desc), '[]'::jsonb)
  into v_rows
  from public.golf_score_entry_logs l
  join public.profiles p on p.id = l.entered_by
  where l.match_id = p_match_id
    and (
      public.is_club_admin(v_club)
      or l.target_user_id = v_uid
    );

  return v_rows;
end;
$$;

revoke all on function public.list_my_golf_score_entry_logs(uuid)
  from public, anon, authenticated;
grant execute on function public.list_my_golf_score_entry_logs(uuid) to authenticated;

-- ── 8. edit_golf_scores: 로그·알림 ──────────────────────────────
create or replace function public.edit_golf_scores(
  p_match_id uuid,
  p_scores jsonb,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_match public.matches%rowtype;
  v_round public.golf_rounds%rowtype;
  v_score jsonb;
  v_user uuid;
  v_gross int;
  v_holes int[];
  v_mulligans int;
  v_before jsonb;
  v_after jsonb := '[]'::jsonb;
  v_n int;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
  v_metric public.rating_metric;
  v_prev public.golf_scores%rowtype;
  v_editor_name text;
begin
  if v_uid is null then
    raise exception 'UNAUTHORIZED' using errcode = 'P0001';
  end if;
  if p_match_id is null or jsonb_typeof(p_scores) is distinct from 'array' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select * into v_match from public.matches where id = p_match_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_match.sport is distinct from 'golf' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if v_match.status not in ('pending', 'confirmed') then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;

  select * into v_round from public.golf_rounds where match_id = v_match.id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;

  if v_match.status = 'confirmed' then
    if not public.is_club_admin(v_match.club_id) then
      raise exception 'FORBIDDEN' using errcode = 'P0001';
    end if;
    if v_reason is null then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  else
    if v_match.entered_by is distinct from v_uid
       and not exists (
         select 1 from public.match_participants mp
         where mp.match_id = v_match.id and mp.user_id = v_uid
       ) then
      raise exception 'FORBIDDEN' using errcode = 'P0001';
    end if;
  end if;

  v_n := jsonb_array_length(p_scores);
  if v_n < 1 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_scores) e
    where (e->>'user_id')::uuid is null
       or not exists (
         select 1 from public.golf_scores gs
         where gs.match_id = v_match.id and gs.user_id = (e->>'user_id')::uuid
       )
  ) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from (
      select (e->>'user_id')::uuid as uid from jsonb_array_elements(p_scores) e
    ) t group by uid having count(*) > 1
  ) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'user_id', gs.user_id, 'gross', gs.gross, 'hole_scores', to_jsonb(gs.hole_scores),
    'mulligans_used', gs.mulligans_used
  ) order by gs.user_id), '[]'::jsonb)
  into v_before
  from public.golf_scores gs where gs.match_id = v_match.id;

  select coalesce(nullif(btrim(nickname), ''), '회원') into v_editor_name
  from public.profiles where id = v_uid;

  for v_score in select * from jsonb_array_elements(p_scores)
  loop
    v_user := (v_score->>'user_id')::uuid;
    v_gross := (v_score->>'gross')::int;
    v_mulligans := coalesce((v_score->>'mulligans_used')::int, 0);
    if v_gross is null or v_gross < 18 or v_gross > 200 then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    v_holes := null;
    if v_score ? 'hole_scores' then
      if jsonb_typeof(v_score->'hole_scores') is distinct from 'array' then
        raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
      end if;
      v_holes := public.golf_parse_int_array(v_score->'hole_scores');
      if not public.golf_hole_scores_ok(v_round.holes, v_gross, v_holes) then
        raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
      end if;
    end if;

    select * into v_prev
    from public.golf_scores
    where match_id = v_match.id and user_id = v_user;

    update public.golf_scores
    set gross = v_gross,
        hole_scores = v_holes,
        mulligans_used = v_mulligans
    where match_id = v_match.id and user_id = v_user;

    v_after := v_after || jsonb_build_array(jsonb_build_object(
      'user_id', v_user, 'gross', v_gross, 'hole_scores', to_jsonb(v_holes),
      'mulligans_used', v_mulligans
    ));

    if v_prev.gross is distinct from v_gross
       or v_prev.hole_scores is distinct from v_holes then
      insert into public.golf_score_entry_logs (
        club_id, match_id, target_user_id, entered_by,
        before_gross, after_gross, before_holes, after_holes
      ) values (
        v_match.club_id, v_match.id, v_user, v_uid,
        v_prev.gross, v_gross, v_prev.hole_scores, v_holes
      );

      if v_user is distinct from v_uid then
        begin
          perform public.enqueue_notification(
            v_user,
            v_match.club_id,
            'match.score_entered',
            'notif.match.score_entered.title',
            'notif.match.score_entered.body',
            jsonb_build_object('name', v_editor_name),
            '/match/' || v_match.id::text,
            'match.score_entered:' || v_match.id::text || ':' || v_user::text
              || ':' || to_char(date_trunc('minute', now()), 'YYYYMMDDHH24MI'),
            now()
          );
        exception when others then
          null;
        end;
      end if;
    end if;
  end loop;

  insert into public.audit_logs (club_id, actor_id, action, target, before, after)
  values (
    v_match.club_id,
    v_uid,
    case when v_match.status = 'confirmed' then 'match.edit_confirmed' else 'match.edit_golf_scores' end,
    jsonb_build_object('match_id', v_match.id, 'reason', v_reason),
    v_before,
    v_after
  );

  if v_match.status = 'confirmed' then
    v_metric := case
      when v_round.round_kind = 'screen' then 'handicap_screen'::public.rating_metric
      else 'handicap_field'::public.rating_metric
    end;
    perform public.rebuild_ratings(v_match.club_id, v_metric);
  end if;
end;
$$;

revoke all on function public.edit_golf_scores(uuid, jsonb, text)
  from public, anon, authenticated;
grant execute on function public.edit_golf_scores(uuid, jsonb, text) to authenticated;

-- ── 9. 회원 병합 대상 (profiles FK 신규 열) ─────────────────────
create or replace function public.merge_member_reference_targets()
returns table(table_name text, column_name text)
language sql
immutable
set search_path = public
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
    ('event_rsvps', 'set_by'),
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
    ('club_course_overrides', 'updated_by'),
    ('golf_course_hole_history', 'changed_by'),
    ('account_deletions', 'user_id'),
    ('account_export_events', 'user_id'),
    ('member_grades', 'user_id'),
    ('member_grades', 'updated_by'),
    ('play_sessions', 'opened_by'),
    ('session_players', 'user_id'),
    ('session_players', 'checked_in_by'),
    ('session_queue', 'created_by'),
    ('session_games', 'updated_by'),
    ('session_games', 'pending_format_by'),
    ('session_game_edits', 'edited_by'),
    ('xp_events', 'user_id'),
    ('user_badges', 'user_id'),
    ('local_rules', 'updated_by'),
    ('local_rule_history', 'changed_by'),
    ('local_rule_acks', 'user_id'),
    ('bylaw_versions', 'created_by'),
    ('bylaw_ballots', 'user_id'),
    ('bylaw_consents', 'user_id'),
    ('albums', 'created_by'),
    ('media', 'uploader_id'),
    ('upload_reservations', 'user_id'),
    ('user_upload_daily', 'user_id'),
    ('media_reports', 'reporter'),
    ('media_edge_idempotency', 'user_id'),
    ('analytics_events', 'user_id'),
    ('club_analytics_settings', 'updated_by'),
    ('platform_admins', 'user_id'),
    ('club_subscriptions', 'payer_user_id'),
    ('member_scorecard_ocr_usage', 'user_id'),
    ('golf_score_entry_logs', 'target_user_id'),
    ('golf_score_entry_logs', 'entered_by')
$$;

revoke execute on function public.merge_member_reference_targets()
  from public, anon, authenticated;

-- ── 10. 복합키 병합 목록·병합 분기 (OCR usage count 합산) ──
create or replace function public.merge_member_composite_key_targets()
returns table(table_name text, column_name text)
language sql
immutable
set search_path = public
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
    ('member_grades', 'user_id'),
    ('session_players', 'user_id'),
    ('xp_events', 'user_id'),
    ('user_badges', 'user_id'),
    ('local_rule_acks', 'user_id'),
    ('bylaw_ballots', 'user_id'),
    ('bylaw_consents', 'user_id'),
    ('user_upload_daily', 'user_id'),
    ('media_edge_idempotency', 'user_id'),
    -- T-074: PK (user_id)
    ('platform_admins', 'user_id'),
    ('member_scorecard_ocr_usage', 'user_id')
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
    elsif r.table_name = 'session_players' and r.column_name = 'user_id' then
      update public.session_players f set user_id = p_to
      where f.user_id = p_from and not exists (
        select 1 from public.session_players t where t.session_id = f.session_id and t.user_id = p_to);
      delete from public.session_players where user_id = p_from;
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
    elsif r.table_name = 'xp_events' and r.column_name = 'user_id' then
      delete from public.xp_events f
      where f.user_id = p_from
        and exists (
          select 1 from public.xp_events t
          where t.club_id = f.club_id
            and t.user_id = p_to
            and t.rule_key = f.rule_key
            and t.ref_id = f.ref_id
        );
      update public.xp_events set user_id = p_to where user_id = p_from;
    elsif r.table_name = 'user_badges' and r.column_name = 'user_id' then
      delete from public.user_badges f
      where f.user_id = p_from
        and exists (
          select 1 from public.user_badges t
          where t.club_id = f.club_id
            and t.user_id = p_to
            and t.badge_id = f.badge_id
        );
      update public.user_badges set user_id = p_to where user_id = p_from;
      update public.user_badges ub
      set featured = false
      from (
        select x.ctid as rid,
               row_number() over (
                 partition by x.club_id
                 order by x.earned_at asc, x.badge_id
               ) as rn
        from public.user_badges x
        where x.user_id = p_to and x.featured
      ) ranked
      where ub.ctid = ranked.rid and ranked.rn > 3;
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
    elsif r.table_name = 'local_rule_acks' and r.column_name = 'user_id' then
      update public.local_rule_acks t
      set acked_version_at = greatest(t.acked_version_at, f.acked_version_at)
      from public.local_rule_acks f
      where f.user_id = p_from and t.user_id = p_to and t.club_id = f.club_id;
      delete from public.local_rule_acks f
      using public.local_rule_acks t
      where f.user_id = p_from and t.user_id = p_to and t.club_id = f.club_id;
      update public.local_rule_acks set user_id = p_to where user_id = p_from;
    elsif r.table_name = 'bylaw_ballots' and r.column_name = 'user_id' then
      update public.bylaw_ballots t
      set choice = case when t.cast_at >= f.cast_at then t.choice else f.choice end,
          cast_at = greatest(t.cast_at, f.cast_at)
      from public.bylaw_ballots f
      where f.user_id = p_from and t.user_id = p_to and t.vote_id = f.vote_id;
      delete from public.bylaw_ballots f
      using public.bylaw_ballots t
      where f.user_id = p_from and t.user_id = p_to and t.vote_id = f.vote_id;
      update public.bylaw_ballots set user_id = p_to where user_id = p_from;
    elsif r.table_name = 'bylaw_consents' and r.column_name = 'user_id' then
      update public.bylaw_consents t
      set consented_at = least(t.consented_at, f.consented_at)
      from public.bylaw_consents f
      where f.user_id = p_from and t.user_id = p_to
        and t.club_id = f.club_id and t.version_id = f.version_id;
      delete from public.bylaw_consents f
      using public.bylaw_consents t
      where f.user_id = p_from and t.user_id = p_to
        and t.club_id = f.club_id and t.version_id = f.version_id;
      update public.bylaw_consents set user_id = p_to where user_id = p_from;
    elsif r.table_name = 'user_upload_daily' and r.column_name = 'user_id' then
      update public.user_upload_daily t
      set bytes = t.bytes + f.bytes,
          files = t.files + f.files
      from public.user_upload_daily f
      where f.user_id = p_from and t.user_id = p_to
        and t.club_id = f.club_id and t.day = f.day;
      delete from public.user_upload_daily f
      using public.user_upload_daily t
      where f.user_id = p_from and t.user_id = p_to
        and t.club_id = f.club_id and t.day = f.day;
      update public.user_upload_daily set user_id = p_to where user_id = p_from;
    elsif r.table_name = 'media_edge_idempotency' and r.column_name = 'user_id' then
      delete from public.media_edge_idempotency f
      using public.media_edge_idempotency t
      where f.user_id = p_from and t.user_id = p_to
        and t.scope = f.scope and t.key = f.key;
      update public.media_edge_idempotency set user_id = p_to where user_id = p_from;

    elsif r.table_name = 'member_scorecard_ocr_usage' and r.column_name = 'user_id' then
      update public.member_scorecard_ocr_usage t
      set count = t.count + f.count,
          updated_at = greatest(t.updated_at, f.updated_at)
      from public.member_scorecard_ocr_usage f
      where f.user_id = p_from and t.user_id = p_to
        and t.club_id = f.club_id and t.usage_date = f.usage_date;
      delete from public.member_scorecard_ocr_usage f
      using public.member_scorecard_ocr_usage t
      where f.user_id = p_from and t.user_id = p_to
        and t.club_id = f.club_id and t.usage_date = f.usage_date;
      update public.member_scorecard_ocr_usage set user_id = p_to where user_id = p_from;
    elsif r.table_name = 'platform_admins' and r.column_name = 'user_id' then
      delete from public.platform_admins where user_id = p_from
        and exists (select 1 from public.platform_admins t where t.user_id = p_to);
      update public.platform_admins set user_id = p_to where user_id = p_from;
    else
      execute format(
        'update public.%I set %I = $1 where %I = $2',
        r.table_name, r.column_name, r.column_name
      ) using p_to, p_from;
    end if;
  end loop;

  update public.session_queue
  set user_ids = public._bm_uuid_array_replace(user_ids, p_from, p_to)
  where p_from = any (user_ids);

  update public.session_games
  set team1 = public._bm_uuid_array_replace(team1, p_from, p_to),
      team2 = public._bm_uuid_array_replace(team2, p_from, p_to)
  where p_from = any (team1) or p_from = any (team2);

  update public.profiles
  set merged_into = p_to,
      is_placeholder = false,
      deleted_at = coalesce(deleted_at, now())
  where id = p_from;
end;
$$;

revoke execute on function public.merge_member_reference_targets()
  from public, anon, authenticated;
revoke execute on function public.merge_member_composite_key_targets()
  from public, anon, authenticated;
revoke execute on function public.merge_member_references(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.merge_member_references(uuid, uuid) to service_role;


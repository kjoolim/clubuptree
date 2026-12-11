-- T-049: 골프장·코스 기초데이터·검색 (FR-B28, SCR-438a, 04_DATA_MODEL §6-2a, 05_API §2.0a)
-- 모든 클럽이 같이 쓰는 공용 데이터. 회원은 읽기만, 쓰기는 가져오기 스크립트(service role)와 RPC만.
-- 기록(golf_rounds.course_name·holes·par)과 일정(course_name)은 이름을 복사해 두므로 기초데이터가 바뀌어도 지난 기록은 그대로다.

-- 이름 검색용 정리: 소문자, 괄호 안 설명·공백·기호 제거, 'CC/GC/컨트리클럽/골프클럽' 같은 끝말 제거
create or replace function public.golf_name_norm(p_name text)
returns text
language sql
immutable
parallel safe
as $$
  select regexp_replace(
    regexp_replace(
      regexp_replace(lower(coalesce(p_name, '')), '\([^)]*\)', '', 'g'),
      '[^0-9a-z가-힣]', '', 'g'
    ),
    '(컨트리클럽|골프앤리조트|골프앤드리조트|골프리조트|골프클럽|골프장|골프링크스|countryclub|golfclub|golfresort|cc|gc)$',
    ''
  );
$$;

revoke all on function public.golf_name_norm(text) from public, anon, authenticated;
grant execute on function public.golf_name_norm(text) to service_role;

create table public.golf_venues (
  id uuid primary key default gen_random_uuid(),
  source text not null check (source in ('mcst', 'mois', 'user')),
  source_key text,
  kind text not null check (kind in ('field', 'screen')),
  name text not null check (char_length(name) between 1 and 60),
  name_norm text generated always as (public.golf_name_norm(name)) stored not null,
  sido text,
  sigungu text,
  address text,
  region_code text,
  holes_total int check (holes_total between 1 and 99),
  ownership text,
  status text not null default 'open' check (status in ('open', 'closed')),
  map_url text check (map_url ~* '^https?://'),
  verified boolean not null default false,
  created_by uuid references public.profiles,
  updated_at timestamptz not null default now(),
  unique (source, source_key)
);
comment on column public.golf_venues.source_key is '원본 식별. 문체부 현황은 시군구코드:정리한 이름(golf_name_norm과 같은 규칙) (scripts/golf-venues/import-mcst.ts)';
comment on column public.golf_venues.map_url is '카카오 지도 링크만. 지도 검색 결과 자체는 저장하지 않는다 (FR-B28 ⑦)';

create index golf_venues_name_trgm on public.golf_venues using gin (name_norm extensions.gin_trgm_ops);

create trigger golf_venues_set_updated_at
before update on public.golf_venues
for each row execute function public.set_updated_at();

create table public.golf_venue_courses (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references public.golf_venues on delete cascade,
  name text not null check (char_length(name) between 1 and 20),
  holes int not null check (holes in (9, 18)),
  par int not null check (par between 27 and 80),
  sort int not null default 0,
  status text not null default 'active' check (status in ('active', 'archived')),
  verified boolean not null default false,
  created_by uuid references public.profiles,
  created_at timestamptz not null default now(),
  unique (venue_id, name)
);

create index golf_venue_courses_venue_idx on public.golf_venue_courses (venue_id, sort);

create table public.golf_course_suggestions (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references public.golf_venues on delete cascade,
  kind text not null check (kind in ('add_course', 'rename', 'par', 'archive', 'venue_info', 'close_venue')),
  payload jsonb not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_by uuid not null references public.profiles,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create index golf_course_suggestions_creator_idx on public.golf_course_suggestions (created_by, created_at);

alter table public.golf_venues enable row level security;
alter table public.golf_venue_courses enable row level security;
alter table public.golf_course_suggestions enable row level security;

create policy golf_venues_select on public.golf_venues
for select to authenticated using (true);
create policy golf_venue_courses_select on public.golf_venue_courses
for select to authenticated using (true);
create policy golf_course_suggestions_select on public.golf_course_suggestions
for select to authenticated using (created_by = auth.uid());

revoke all on table public.golf_venues from public, anon, authenticated;
revoke all on table public.golf_venue_courses from public, anon, authenticated;
revoke all on table public.golf_course_suggestions from public, anon, authenticated;
grant select on table public.golf_venues to authenticated;
grant select on table public.golf_venue_courses to authenticated;
grant select on table public.golf_course_suggestions to authenticated;
-- 가져오기 스크립트·운영팀 확인(service role)
grant select, insert, update on table public.golf_venues to service_role;
grant select, insert, update on table public.golf_venue_courses to service_role;
grant select, update on table public.golf_course_suggestions to service_role;

-- 연결: 장소 ↔ 골프장, 라운드 ↔ 골프장·전반/후반 코스
alter table public.club_places
  add column golf_venue_id uuid references public.golf_venues on delete set null;
comment on column public.club_places.golf_venue_id is '연결한 골프장(FR-B28 ④). course_labels는 그 골프장 코스 이름으로 채우고 사용자가 고칠 수 있다';

alter table public.golf_rounds
  add column venue_id uuid references public.golf_venues on delete set null,
  add column front_course_id uuid references public.golf_venue_courses on delete set null,
  add column back_course_id uuid references public.golf_venue_courses on delete set null;
comment on column public.golf_rounds.venue_id is 'course_name·holes·par는 복사본(기록 보존, FR-A25). 이 열은 어느 골프장이었는지만';

create index golf_rounds_venue_idx on public.golf_rounds (venue_id) where venue_id is not null;
create index club_places_golf_venue_idx on public.club_places (golf_venue_id) where golf_venue_id is not null;

-- 연동(병합) 대상에 공용 골프장 데이터의 작성자 열을 더한다 (T-019 TC-DB-RS-04)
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
    ('golf_course_suggestions', 'created_by')
$$;
revoke execute on function public.merge_member_reference_targets() from public, anon, authenticated;

-- ── search_golf_venues ──────────────────────────────────────
-- 이름 부분 일치(name_norm, trigram), 폐업 제외. 클럽을 주면 '우리 클럽이 간 곳' → 클럽 지역 가까운 순.
-- 클럽 지역은 아직 clubs.region 글자(예: '경기 의정부')뿐이라 시군구 → 시도 순으로 글자를 맞춰 본다.
create or replace function public.search_golf_venues(
  p_q text,
  p_kind text default null,
  p_club_id uuid default null,
  p_mine_only boolean default false,
  p_limit int default 20
)
returns table (
  id uuid,
  name text,
  kind text,
  sido text,
  sigungu text,
  holes_total int,
  ownership text,
  verified boolean,
  map_url text,
  courses jsonb,
  club_used boolean
)
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
#variable_conflict use_column
declare
  v_q text := nullif(trim(coalesce(p_q, '')), '');
  v_norm text;
  v_region text;
  v_limit int := least(greatest(coalesce(p_limit, 20), 1), 30);
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if p_kind is not null and p_kind not in ('field', 'screen') then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if p_club_id is not null then
    if not public.is_club_member(p_club_id) then
      raise exception 'FORBIDDEN' using errcode = 'P0001';
    end if;
    select c.region into v_region from public.clubs c where c.id = p_club_id;
  end if;
  if coalesce(p_mine_only, false) and p_club_id is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  v_norm := public.golf_name_norm(v_q);
  if v_norm = '' then
    v_norm := regexp_replace(lower(coalesce(v_q, '')), '\s+', '', 'g');
  end if;

  return query
  with used as (
    select distinct gr.venue_id as vid
    from public.golf_rounds gr
    join public.matches m on m.id = gr.match_id
    where p_club_id is not null and m.club_id = p_club_id and gr.venue_id is not null
    union
    select distinct cp.golf_venue_id
    from public.club_places cp
    where p_club_id is not null and cp.club_id = p_club_id
      and cp.golf_venue_id is not null and cp.archived_at is null
  ),
  hits as (
    select
      v.*,
      (u.vid is not null) as is_used,
      case
        when v_region is null then 2
        when v.sigungu is not null
          and position(regexp_replace(v.sigungu, '(시|군|구)$', '') in v_region) > 0 then 0
        when v.sido is not null and position(v.sido in v_region) > 0 then 1
        else 2
      end as near_rank,
      case when v_norm = '' then 0 else similarity(v.name_norm, v_norm) end as sim
    from public.golf_venues v
    left join used u on u.vid = v.id
    where v.status = 'open'
      and (p_kind is null or v.kind = p_kind)
      and (not coalesce(p_mine_only, false) or u.vid is not null)
      and (
        v_norm = ''
        or v.name_norm like '%' || v_norm || '%'
        or v.name_norm % v_norm
      )
  )
  select
    h.id, h.name, h.kind, h.sido, h.sigungu, h.holes_total, h.ownership, h.verified, h.map_url,
    coalesce((
      select jsonb_agg(
        jsonb_build_object('id', c.id, 'name', c.name, 'holes', c.holes, 'par', c.par, 'verified', c.verified)
        order by c.sort, c.name
      )
      from public.golf_venue_courses c
      where c.venue_id = h.id and c.status = 'active'
    ), '[]'::jsonb),
    h.is_used
  from hits h
  order by h.is_used desc, h.near_rank, (h.name_norm like '%' || v_norm || '%') desc, h.sim desc, h.name
  limit v_limit;
end;
$$;

revoke all on function public.search_golf_venues(text, text, uuid, boolean, int) from public, anon, authenticated;
grant execute on function public.search_golf_venues(text, text, uuid, boolean, int) to authenticated;

-- ── upsert_place (0060) + golf_venue_id ─────────────────────
create or replace function public.upsert_place(p_place jsonb, p_apply_to_future boolean default false)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid := nullif(p_place->>'id', '')::uuid;
  v_club uuid := nullif(p_place->>'club_id', '')::uuid;
  v_name text := nullif(trim(p_place->>'name'), '');
  v_url text := nullif(trim(p_place->>'map_url'), '');
  v_note text := nullif(trim(p_place->>'note'), '');
  v_venue uuid := nullif(p_place->>'golf_venue_id', '')::uuid;
  v_labels text[];
  v_existing public.club_places;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;

  if v_id is not null then
    select * into v_existing from public.club_places where id = v_id;
    if not found then
      raise exception 'NOT_FOUND' using errcode = 'P0001';
    end if;
    v_club := v_existing.club_id;
  end if;
  if v_club is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(v_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_existing.archived_at is not null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  if jsonb_typeof(p_place->'course_labels') = 'array' then
    select array_agg(nullif(trim(x), '')) into v_labels
    from jsonb_array_elements_text(p_place->'course_labels') as x;
    if v_labels = array[null, null]::text[] then
      v_labels := null;
    end if;
  end if;

  if v_venue is not null and not exists (select 1 from public.golf_venues where id = v_venue) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if v_venue is not null
     and (select c.sport from public.clubs c where c.id = v_club) <> 'golf' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  if v_name is null or char_length(v_name) > 60
     or (v_url is not null and v_url !~* '^https?://')
     or (v_note is not null and char_length(v_note) > 200)
     or (v_labels is not null and (
       cardinality(v_labels) <> 2
       or v_labels[1] is null or v_labels[2] is null
       or char_length(v_labels[1]) > 20 or char_length(v_labels[2]) > 20
     )) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  if v_id is null then
    perform 1 from public.clubs where id = v_club for update;
    if (select count(*) from public.club_places where club_id = v_club and archived_at is null) >= 20 then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    insert into public.club_places (club_id, name, map_url, note, course_labels, golf_venue_id, sort, is_default)
    values (
      v_club, v_name, v_url, v_note, v_labels, v_venue,
      coalesce((select max(sort) + 1 from public.club_places where club_id = v_club), 0),
      not exists (
        select 1 from public.club_places
        where club_id = v_club and is_default and archived_at is null
      )
    )
    returning id into v_id;
    update public.clubs set home_place_id = v_id
    where id = v_club and home_place_id is null
      and exists (select 1 from public.club_places where id = v_id and is_default);
    return v_id;
  end if;

  update public.club_places
  set name = v_name, map_url = v_url, note = v_note, course_labels = v_labels, golf_venue_id = v_venue
  where id = v_id;

  if coalesce(p_apply_to_future, false) then
    perform public._apply_place_to_future(v_id, v_id);
  end if;
  return v_id;
end;
$$;

revoke all on function public.upsert_place(jsonb, boolean) from public, anon, authenticated;
grant execute on function public.upsert_place(jsonb, boolean) to authenticated;

-- ── submit_golf_round (0048) + venue_id·front/back_course_id ─
-- 코스를 고르면 holes·par가 고른 코스 합과 같아야 한다(앱이 자동으로 채운 값). course_name은 앱이 만든 복사본 그대로 저장.
create or replace function public.submit_golf_round(p_payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_club uuid := (p_payload->>'club_id')::uuid;
  v_event uuid := nullif(p_payload->>'event_id', '')::uuid;
  v_played timestamptz := coalesce((p_payload->>'played_at')::timestamptz, now());
  v_key uuid := nullif(p_payload->>'idempotency_key', '')::uuid;
  v_kind text := nullif(p_payload->>'round_kind', '');
  v_course text := nullif(trim(p_payload->>'course_name'), '');
  v_holes int := (p_payload->>'holes')::int;
  v_par int := (p_payload->>'par')::int;
  v_course_rating numeric := nullif(p_payload->>'course_rating', '')::numeric;
  v_slope_rating int := nullif(p_payload->>'slope_rating', '')::int;
  v_venue uuid := nullif(p_payload->>'venue_id', '')::uuid;
  v_front uuid := nullif(p_payload->>'front_course_id', '')::uuid;
  v_back uuid := nullif(p_payload->>'back_course_id', '')::uuid;
  v_front_row public.golf_venue_courses;
  v_back_row public.golf_venue_courses;
  v_local_rules jsonb := coalesce(p_payload->'local_rules_applied', '[]'::jsonb);
  v_scores jsonb := coalesce(p_payload->'scores', '[]'::jsonb);
  v_settings public.club_settings%rowtype;
  v_admin boolean;
  v_match uuid;
  v_score jsonb;
  v_user uuid;
  v_gross int;
  v_mulligans int;
  v_hole_scores int[];
  v_has_placeholder boolean := false;
  v_notify uuid;
  v_n_scores int;
begin
  if v_uid is null then
    raise exception 'UNAUTHORIZED' using errcode = 'P0001';
  end if;
  if v_club is null or v_kind is null or v_kind not in ('screen', 'field')
    or v_course is null or v_holes is null or v_holes not in (9, 18)
    or v_par is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if not public.is_club_member(v_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  if v_venue is null and (v_front is not null or v_back is not null) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if v_venue is not null and not exists (select 1 from public.golf_venues where id = v_venue) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if v_back is not null and v_front is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if v_front is not null then
    select * into v_front_row from public.golf_venue_courses
    where id = v_front and venue_id = v_venue and status = 'active';
    if not found then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    if v_back is not null then
      select * into v_back_row from public.golf_venue_courses
      where id = v_back and venue_id = v_venue and status = 'active';
      if not found then
        raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
      end if;
    end if;
    if v_holes <> v_front_row.holes + coalesce(v_back_row.holes, 0)
       or v_par <> v_front_row.par + coalesce(v_back_row.par, 0) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end if;

  v_n_scores := jsonb_array_length(v_scores);
  if v_n_scores < 1 or v_n_scores > 4 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  if exists (
    select 1
    from (
      select (e->>'user_id')::uuid as uid
      from jsonb_array_elements(v_scores) e
    ) t
    group by uid
    having count(*) > 1
  ) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  if v_key is not null then
    select id into v_match from public.matches where idempotency_key = v_key;
    if v_match is not null then
      return v_match;
    end if;
  end if;

  select * into v_settings from public.club_settings where club_id = v_club;
  v_admin := public.is_club_admin(v_club);

  -- 일반 회원은 본인 스코어 필수. 운영진은 대신 입력 가능(월례회·대리 입력).
  if not v_admin and not exists (
    select 1
    from jsonb_array_elements(v_scores) e
    where (e->>'user_id')::uuid = v_uid
  ) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select exists (
    select 1
    from jsonb_array_elements(v_scores) e
    join public.profiles p on p.id = (e->>'user_id')::uuid
    where p.is_placeholder
  ) into v_has_placeholder;

  for v_score in select * from jsonb_array_elements(v_scores)
  loop
    v_gross := (v_score->>'gross')::int;
    if v_gross is null or v_gross < 18 or v_gross > 200 then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end loop;

  insert into public.matches (
    club_id, sport, event_id, played_at, status,
    entered_by, entered_as_admin, idempotency_key, auto_confirm_at, local_rules_applied
  ) values (
    v_club, 'golf', v_event, v_played,
    'pending',
    v_uid, v_admin, v_key,
    case
      when v_admin then null
      when v_has_placeholder then null
      when coalesce(v_settings.auto_confirm_hours, 0) <= 0 then null
      else now() + make_interval(hours => v_settings.auto_confirm_hours)
    end,
    v_local_rules
  )
  returning id into v_match;

  for v_score in select * from jsonb_array_elements(v_scores)
  loop
    v_user := (v_score->>'user_id')::uuid;
    v_gross := (v_score->>'gross')::int;
    v_mulligans := coalesce((v_score->>'mulligans_used')::int, 0);
    v_hole_scores := null;
    if v_score ? 'hole_scores' and jsonb_typeof(v_score->'hole_scores') = 'array' then
      select array_agg((x)::int)
        into v_hole_scores
      from jsonb_array_elements_text(v_score->'hole_scores') t(x);
    end if;

    insert into public.match_participants(match_id, user_id, side, result)
    values (v_match, v_user, 1, null);

    insert into public.golf_scores(
      match_id, user_id, gross, hole_scores, mulligans_used
    ) values (v_match, v_user, v_gross, v_hole_scores, v_mulligans);
  end loop;

  insert into public.golf_rounds(
    match_id, round_kind, course_name, holes, par, course_rating, slope_rating,
    venue_id, front_course_id, back_course_id
  ) values (
    v_match, v_kind, v_course, v_holes, v_par, v_course_rating, v_slope_rating,
    v_venue, v_front, v_back
  );

  if v_admin then
    update public.matches set status = 'confirmed' where id = v_match;
  else
    for v_notify in
      select mp.user_id
      from public.match_participants mp
      join public.profiles p on p.id = mp.user_id
      where mp.match_id = v_match
        and mp.user_id is distinct from v_uid
        and not p.is_placeholder
    loop
      perform public.enqueue_notification(
        v_notify,
        v_club,
        'match.confirm_request',
        'push.match.confirm_request.title',
        'push.match.confirm_request.body',
        jsonb_build_object('match_id', v_match),
        '/match/' || v_match::text,
        'match.confirm_request:' || v_match::text
      );
    end loop;
  end if;

  return v_match;
end;
$$;

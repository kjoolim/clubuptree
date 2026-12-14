-- CLU-177: 골프 코스 홀 마스터 · 클럽 덮어쓰기 · 라운드 스냅샷
-- FR-B10·B28·B29. 마스터는 golf_venue_courses(서비스/플랫폼만 직접 수정).
-- 클럽 운영진은 club_course_overrides만 upsert. 제안(hole_pars) 승인 시 마스터 반영.
-- 번호 임시(0105): E(0104) 머지 후 main 최신+1로 확정·필요 시 번호 변경.
-- 0087 수정 금지: golf_hole_pars_ok를 여기서 재정의(홀 파 3~6). CHECK는 drop/add로 재연결.

-- ══════════════════════════════════════════════════════════════
-- 0. 홀 파 허용 범위 3~6 (일부 코스에 파6 존재)
-- ══════════════════════════════════════════════════════════════

create or replace function public.golf_hole_pars_ok(
  p_holes int,
  p_par int,
  p_pars int[]
)
returns boolean
language sql
immutable
as $$
  select p_pars is null
    or (
      p_holes in (9, 18)
      and cardinality(p_pars) = p_holes
      and p_pars <@ array[3, 4, 5, 6]::int[]
      and (select coalesce(sum(x), 0) from unnest(p_pars) t(x)) = p_par
    );
$$;

revoke all on function public.golf_hole_pars_ok(int, int, int[])
  from public, anon, authenticated;

-- CHECK는 함수 OID가 아니라 이름으로 호출하나, 재정의 후에도 명시적으로 다시 건다.
alter table public.golf_venue_courses
  drop constraint if exists golf_venue_courses_hole_pars_ok;

alter table public.golf_venue_courses
  add constraint golf_venue_courses_hole_pars_ok
  check (public.golf_hole_pars_ok(holes, par, hole_pars));

-- 9홀 상한: 파6 1~2홀을 허용하려면 40으로는 빡빡해 45로 (18홀 54~80은 그대로)
create or replace function public.golf_course_valid(p_name text, p_holes int, p_par int)
returns boolean
language sql
immutable
as $$
  select char_length(coalesce(p_name, '')) between 1 and 20
    and (
      (p_holes = 9 and p_par between 27 and 45)
      or (p_holes = 18 and p_par between 54 and 80)
    );
$$;

revoke all on function public.golf_course_valid(text, int, int)
  from public, anon, authenticated;

-- ══════════════════════════════════════════════════════════════
-- 1. 마스터 열: hole_handicaps · hole_source · hole_confidence
-- ══════════════════════════════════════════════════════════════

create or replace function public.golf_hole_handicaps_ok(
  p_holes int,
  p_handicaps int[]
)
returns boolean
language sql
immutable
as $$
  select p_handicaps is null
    or (
      p_holes in (9, 18)
      and cardinality(p_handicaps) = p_holes
      and not exists (
        select 1 from unnest(p_handicaps) t(x)
        where x is null or x < 1 or x > 18
      )
    );
$$;

revoke all on function public.golf_hole_handicaps_ok(int, int[])
  from public, anon, authenticated;

-- 마스터가 '확인됨'이려면 official|cross_checked만 (single_source는 확인 전)
create or replace function public.golf_course_verified_ok(
  p_verified boolean,
  p_confidence text
)
returns boolean
language sql
immutable
as $$
  select not coalesce(p_verified, false)
    or p_confidence in ('official', 'cross_checked');
$$;

revoke all on function public.golf_course_verified_ok(boolean, text)
  from public, anon, authenticated;

alter table public.golf_venue_courses
  add column if not exists hole_handicaps int[],
  add column if not exists hole_source text,
  add column if not exists hole_confidence text;

alter table public.golf_venue_courses
  drop constraint if exists golf_venue_courses_hole_handicaps_ok;

alter table public.golf_venue_courses
  add constraint golf_venue_courses_hole_handicaps_ok
  check (public.golf_hole_handicaps_ok(holes, hole_handicaps));

alter table public.golf_venue_courses
  drop constraint if exists golf_venue_courses_hole_confidence_check;

alter table public.golf_venue_courses
  add constraint golf_venue_courses_hole_confidence_check
  check (
    hole_confidence is null
    or hole_confidence in ('official', 'cross_checked', 'single_source')
  );

alter table public.golf_venue_courses
  drop constraint if exists golf_venue_courses_verified_confidence_ok;

alter table public.golf_venue_courses
  add constraint golf_venue_courses_verified_confidence_ok
  check (public.golf_course_verified_ok(verified, hole_confidence));

comment on column public.golf_venue_courses.hole_handicaps is
  '홀 핸디캡(스트로크 인덱스) 순서. 9홀 코스는 18홀 조합 SI 참고값일 수 있음. UI 비표시.';
comment on column public.golf_venue_courses.hole_source is
  '홀 파 출처(예: golfpass:2026-12-15). 플랫폼/시드만 기록.';
comment on column public.golf_venue_courses.hole_confidence is
  'official|cross_checked|single_source. verified=true는 official/cross_checked만. single_source=확인 전.';

-- ══════════════════════════════════════════════════════════════
-- 2. 클럽 덮어쓰기 + 변경 이력
-- ══════════════════════════════════════════════════════════════

create table public.club_course_overrides (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs on delete cascade,
  course_id uuid not null references public.golf_venue_courses on delete cascade,
  hole_pars int[] not null,
  hole_handicaps int[],
  updated_by uuid not null references public.profiles,
  updated_at timestamptz not null default now(),
  unique (club_id, course_id)
);

comment on table public.club_course_overrides is
  '클럽별 코스 홀 파·핸디 덮어쓰기. 마스터(golf_venue_courses)는 건드리지 않음. 같은 클럽 회원만 적용.';

create index club_course_overrides_club_idx
  on public.club_course_overrides (club_id);
create index club_course_overrides_course_idx
  on public.club_course_overrides (course_id);

create trigger club_course_overrides_set_updated_at
before update on public.club_course_overrides
for each row execute function public.set_updated_at();

create table public.golf_course_hole_history (
  id bigserial primary key,
  course_id uuid not null references public.golf_venue_courses on delete cascade,
  club_id uuid references public.clubs on delete cascade,
  before jsonb not null,
  after jsonb not null,
  changed_by uuid references public.profiles,
  changed_at timestamptz not null default now()
);

comment on table public.golf_course_hole_history is
  '홀 파·핸디 변경 이력. club_id null=마스터. 되돌리기용. 플랫폼 관리자·service_role만 조회.';

comment on column public.golf_course_hole_history.club_id is
  'null이면 마스터(golf_venue_courses) 변경. 있으면 그 클럽 override.';

create index golf_course_hole_history_course_idx
  on public.golf_course_hole_history (course_id, changed_at desc);
create index golf_course_hole_history_club_idx
  on public.golf_course_hole_history (club_id, changed_at desc)
  where club_id is not null;

alter table public.club_course_overrides enable row level security;
alter table public.golf_course_hole_history enable row level security;

-- 같은 클럽 회원만 override 읽기. 쓰기는 RPC만(grant 없음).
create policy club_course_overrides_select on public.club_course_overrides
for select to authenticated
using (public.is_club_member(club_id));

-- 이력: 플랫폼 관리자만 (P6에 가깝게 — 클라이언트 쓰기는 없음)
create policy golf_course_hole_history_select on public.golf_course_hole_history
for select to authenticated
using (public.is_platform_admin());

revoke all on table public.club_course_overrides from public, anon, authenticated;
revoke all on table public.golf_course_hole_history from public, anon, authenticated;

grant select on table public.club_course_overrides to authenticated;
grant select on table public.golf_course_hole_history to authenticated;

grant select, insert, update, delete on table public.club_course_overrides to service_role;
grant select, insert on table public.golf_course_hole_history to service_role;

-- ══════════════════════════════════════════════════════════════
-- 3. 라운드 스냅샷 (기록 보호)
-- ══════════════════════════════════════════════════════════════

alter table public.golf_rounds
  add column if not exists hole_pars int[];

-- golf_hole_pars_ok(3~6) 재정의 후 CHECK를 명시적으로 다시 연결
alter table public.golf_rounds
  drop constraint if exists golf_rounds_hole_pars_ok;

alter table public.golf_rounds
  add constraint golf_rounds_hole_pars_ok
  check (public.golf_hole_pars_ok(holes, par, hole_pars));

comment on column public.golf_rounds.hole_pars is
  '저장 시점 홀별 파 스냅샷(override 반영). 이후 마스터·override 변경과 무관 (FR-A25).';

-- ══════════════════════════════════════════════════════════════
-- 4. 조회 · upsert RPC
-- ══════════════════════════════════════════════════════════════

create or replace function public.get_course_holes(
  p_course_id uuid,
  p_club_id uuid default null
)
returns table (
  course_id uuid,
  holes int,
  par int,
  hole_pars int[],
  hole_handicaps int[],
  source text,
  verified boolean,
  hole_source text,
  hole_confidence text
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_course public.golf_venue_courses;
  v_ov public.club_course_overrides;
  v_master_ok boolean;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if p_course_id is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select * into v_course
  from public.golf_venue_courses c
  where c.id = p_course_id and c.status = 'active';
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;

  -- verified + official|cross_checked 만 '마스터 확인됨'. single_source·미확인은 확인 전.
  v_master_ok := v_course.verified
    and v_course.hole_confidence in ('official', 'cross_checked');

  if p_club_id is not null then
    if not public.is_club_member(p_club_id) then
      raise exception 'FORBIDDEN' using errcode = 'P0001';
    end if;
    select * into v_ov
    from public.club_course_overrides o
    where o.club_id = p_club_id and o.course_id = p_course_id;
    if found then
      return query select
        v_course.id,
        v_course.holes,
        v_course.par,
        v_ov.hole_pars,
        v_ov.hole_handicaps,
        'club_override'::text,
        v_course.verified,
        v_course.hole_source,
        v_course.hole_confidence;
      return;
    end if;
  end if;

  return query select
    v_course.id,
    v_course.holes,
    v_course.par,
    v_course.hole_pars,
    v_course.hole_handicaps,
    case when v_master_ok then 'master_verified' else 'master_unverified' end,
    v_course.verified,
    v_course.hole_source,
    v_course.hole_confidence;
end;
$$;

comment on function public.get_course_holes(uuid, uuid) is
  '코스 홀 파·핸디. source=club_override|master_verified|master_unverified(single_source·미확인 포함).';

revoke all on function public.get_course_holes(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.get_course_holes(uuid, uuid) to authenticated;

create or replace function public.upsert_club_course_override(
  p_club_id uuid,
  p_course_id uuid,
  p_hole_pars int[],
  p_hole_handicaps int[] default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_course public.golf_venue_courses;
  v_prev public.club_course_overrides;
  v_id uuid;
  v_before jsonb;
  v_after jsonb;
  v_pending uuid;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if p_club_id is null or p_course_id is null or p_hole_pars is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  select * into v_course
  from public.golf_venue_courses c
  where c.id = p_course_id and c.status = 'active';
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;

  if not public.golf_hole_pars_ok(v_course.holes, v_course.par, p_hole_pars) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001', detail = 'hole_pars';
  end if;
  if not public.golf_hole_handicaps_ok(v_course.holes, p_hole_handicaps) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001', detail = 'hole_handicaps';
  end if;

  select * into v_prev
  from public.club_course_overrides
  where club_id = p_club_id and course_id = p_course_id;

  if found then
    v_before := jsonb_build_object(
      'hole_pars', to_jsonb(v_prev.hole_pars),
      'hole_handicaps', to_jsonb(v_prev.hole_handicaps)
    );
  else
    v_before := jsonb_build_object(
      'hole_pars', to_jsonb(v_course.hole_pars),
      'hole_handicaps', to_jsonb(v_course.hole_handicaps),
      'from_master', true
    );
  end if;

  insert into public.club_course_overrides (
    club_id, course_id, hole_pars, hole_handicaps, updated_by
  ) values (
    p_club_id, p_course_id, p_hole_pars, p_hole_handicaps, v_uid
  )
  on conflict (club_id, course_id) do update
    set hole_pars = excluded.hole_pars,
        hole_handicaps = excluded.hole_handicaps,
        updated_by = excluded.updated_by,
        updated_at = now()
  returning id into v_id;

  v_after := jsonb_build_object(
    'hole_pars', to_jsonb(p_hole_pars),
    'hole_handicaps', to_jsonb(p_hole_handicaps)
  );

  insert into public.golf_course_hole_history (
    course_id, club_id, before, after, changed_by
  ) values (
    p_course_id, p_club_id, v_before, v_after, v_uid
  );

  insert into public.audit_logs (club_id, actor_id, action, target, before, after)
  values (
    p_club_id, v_uid, 'golf.override.upsert',
    'golf_venue_course:' || p_course_id::text,
    v_before, v_after
  );

  -- 마스터와 다르면 hole_pars 제안 자동 생성(같은 pending이 이미 있으면 건너뜀)
  if p_hole_pars is distinct from v_course.hole_pars then
    select s.id into v_pending
    from public.golf_course_suggestions s
    where s.venue_id = v_course.venue_id
      and s.kind = 'hole_pars'
      and s.status = 'pending'
      and (s.payload ->> 'course_id') = p_course_id::text
      and s.payload -> 'hole_pars' = to_jsonb(p_hole_pars)
    limit 1;
    if v_pending is null then
      insert into public.golf_course_suggestions (venue_id, kind, payload, created_by)
      values (
        v_course.venue_id,
        'hole_pars',
        jsonb_strip_nulls(jsonb_build_object(
          'course_id', p_course_id,
          'from', to_jsonb(v_course.hole_pars),
          'hole_pars', to_jsonb(p_hole_pars),
          'hole_handicaps', to_jsonb(p_hole_handicaps),
          'club_id', p_club_id
        )),
        v_uid
      );
    end if;
  end if;

  return v_id;
end;
$$;

comment on function public.upsert_club_course_override(uuid, uuid, int[], int[]) is
  '클럽 운영진만. 클럽 회원에게만 적용되는 홀 파 덮어쓰기. 마스터와 다르면 hole_pars 제안 생성.';

revoke all on function public.upsert_club_course_override(uuid, uuid, int[], int[])
  from public, anon, authenticated;
grant execute on function public.upsert_club_course_override(uuid, uuid, int[], int[])
  to authenticated;

-- 운영진 '확인' / 첫 입력 → hole_pars 제안 (플랫폼 review_golf_suggestion으로 확정)
create or replace function public.confirm_course_holes(
  p_club_id uuid,
  p_course_id uuid,
  p_hole_pars int[] default null,
  p_hole_handicaps int[] default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_course public.golf_venue_courses;
  v_pars int[];
  v_handicaps int[];
  v_id uuid;
  v_pending uuid;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if p_club_id is null or p_course_id is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  select * into v_course
  from public.golf_venue_courses c
  where c.id = p_course_id and c.status = 'active';
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;

  v_pars := coalesce(p_hole_pars, v_course.hole_pars);
  v_handicaps := coalesce(p_hole_handicaps, v_course.hole_handicaps);
  if v_pars is null then
    -- hole_pars null 코스: 운영진이 값을 넣어야 함 (후속 UI '코스 홀 정보')
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001', detail = 'hole_pars';
  end if;
  if not public.golf_hole_pars_ok(v_course.holes, v_course.par, v_pars) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001', detail = 'hole_pars';
  end if;
  if not public.golf_hole_handicaps_ok(v_course.holes, v_handicaps) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001', detail = 'hole_handicaps';
  end if;

  -- 입력값이 마스터와 다르면 클럽 override로 즉시 반영
  if v_pars is distinct from v_course.hole_pars
     or v_handicaps is distinct from v_course.hole_handicaps then
    perform public.upsert_club_course_override(p_club_id, p_course_id, v_pars, v_handicaps);
  end if;

  select s.id into v_pending
  from public.golf_course_suggestions s
  where s.venue_id = v_course.venue_id
    and s.kind = 'hole_pars'
    and s.status = 'pending'
    and (s.payload ->> 'course_id') = p_course_id::text
    and s.payload -> 'hole_pars' = to_jsonb(v_pars)
  limit 1;

  if v_pending is not null then
    return v_pending;
  end if;

  insert into public.golf_course_suggestions (venue_id, kind, payload, created_by)
  values (
    v_course.venue_id,
    'hole_pars',
    jsonb_strip_nulls(jsonb_build_object(
      'course_id', p_course_id,
      'from', to_jsonb(v_course.hole_pars),
      'hole_pars', to_jsonb(v_pars),
      'hole_handicaps', to_jsonb(v_handicaps),
      'club_id', p_club_id,
      'confirm', true,
      'hole_confidence', 'cross_checked'
    )),
    v_uid
  )
  returning id into v_id;

  insert into public.audit_logs (club_id, actor_id, action, target, after)
  values (
    p_club_id, v_uid, 'golf.holes.confirm',
    'golf_venue_course:' || p_course_id::text,
    jsonb_build_object('suggestion_id', v_id, 'hole_pars', to_jsonb(v_pars))
  );

  return v_id;
end;
$$;

comment on function public.confirm_course_holes(uuid, uuid, int[], int[]) is
  '클럽 운영진. 홀 파 확인·첫 입력 → hole_pars 제안. 마스터 승인은 review_golf_suggestion.';

revoke all on function public.confirm_course_holes(uuid, uuid, int[], int[])
  from public, anon, authenticated;
grant execute on function public.confirm_course_holes(uuid, uuid, int[], int[])
  to authenticated;

-- ══════════════════════════════════════════════════════════════
-- 5. review_golf_suggestion: 마스터 반영 + 동일 override 정리 + 이력
-- ══════════════════════════════════════════════════════════════

create or replace function public.review_golf_suggestion(p_suggestion_id uuid, p_approve boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_s public.golf_course_suggestions;
  v_p jsonb;
  v_sort int;
  v_pars int[];
  v_handicaps int[];
  v_course_id uuid;
  v_before jsonb;
  v_after jsonb;
  v_course public.golf_venue_courses;
begin
  select * into v_s from public.golf_course_suggestions where id = p_suggestion_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_s.status <> 'pending' then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;
  v_p := v_s.payload;

  if p_approve then
    case v_s.kind
      when 'add_course' then
        v_pars := public.golf_parse_int_array(v_p -> 'hole_pars');
        v_handicaps := public.golf_parse_int_array(v_p -> 'hole_handicaps');
        select coalesce(max(sort) + 1, 0) into v_sort
        from public.golf_venue_courses where venue_id = v_s.venue_id;
        insert into public.golf_venue_courses (
          venue_id, name, holes, par, hole_pars, hole_handicaps, sort, status, verified,
          hole_confidence, created_by
        )
        values (
          v_s.venue_id, v_p ->> 'name', (v_p ->> 'holes')::int, (v_p ->> 'par')::int,
          v_pars, v_handicaps, v_sort, 'active', true, 'cross_checked', v_s.created_by
        )
        on conflict (venue_id, name) do update
          set holes = excluded.holes, par = excluded.par, hole_pars = excluded.hole_pars,
              hole_handicaps = excluded.hole_handicaps,
              sort = excluded.sort, status = 'active', verified = true,
              hole_confidence = 'cross_checked';
      when 'rename' then
        if exists (select 1 from public.golf_venue_courses
                   where venue_id = v_s.venue_id and id <> (v_p ->> 'course_id')::uuid
                     and lower(name) = lower(v_p ->> 'name')) then
          raise exception 'VALIDATION_FAILED' using errcode = 'P0001', detail = 'name';
        end if;
        update public.golf_venue_courses
        set name = v_p ->> 'name',
            verified = true,
            hole_confidence = case
              when hole_confidence in ('official', 'cross_checked') then hole_confidence
              else 'cross_checked'
            end
        where id = (v_p ->> 'course_id')::uuid;
      when 'par' then
        update public.golf_venue_courses
        set par = (v_p ->> 'par')::int,
            hole_pars = null,
            hole_handicaps = null,
            verified = true,
            hole_confidence = 'cross_checked'
        where id = (v_p ->> 'course_id')::uuid;
      when 'hole_pars' then
        v_course_id := (v_p ->> 'course_id')::uuid;
        v_pars := public.golf_parse_int_array(v_p -> 'hole_pars');
        v_handicaps := public.golf_parse_int_array(v_p -> 'hole_handicaps');
        select * into v_course from public.golf_venue_courses where id = v_course_id for update;
        if not found then
          raise exception 'NOT_FOUND' using errcode = 'P0001';
        end if;
        v_before := jsonb_build_object(
          'hole_pars', to_jsonb(v_course.hole_pars),
          'hole_handicaps', to_jsonb(v_course.hole_handicaps),
          'verified', v_course.verified,
          'hole_confidence', v_course.hole_confidence,
          'hole_source', v_course.hole_source
        );
        update public.golf_venue_courses
        set hole_pars = v_pars,
            hole_handicaps = coalesce(v_handicaps, hole_handicaps),
            verified = true,
            hole_confidence = coalesce(
              nullif(v_p ->> 'hole_confidence', ''),
              case
                when hole_confidence = 'official' then 'official'
                else 'cross_checked'
              end
            ),
            hole_source = coalesce(nullif(v_p ->> 'hole_source', ''), hole_source)
        where id = v_course_id;
        v_after := jsonb_build_object(
          'hole_pars', to_jsonb(v_pars),
          'hole_handicaps', to_jsonb(coalesce(v_handicaps, v_course.hole_handicaps)),
          'verified', true,
          'hole_confidence', 'cross_checked'
        );
        insert into public.golf_course_hole_history (
          course_id, club_id, before, after, changed_by
        ) values (
          v_course_id, null, v_before, v_after, null
        );
        -- 승인값과 같은 클럽 override는 마스터와 같아지므로 정리
        delete from public.club_course_overrides
        where course_id = v_course_id
          and hole_pars is not distinct from v_pars
          and (
            v_handicaps is null
            or hole_handicaps is not distinct from v_handicaps
          );
      when 'archive' then
        update public.golf_venue_courses set status = 'archived'
        where id = (v_p ->> 'course_id')::uuid;
      when 'venue_info' then
        update public.golf_venues set
          name = coalesce(v_p ->> 'name', name),
          sido = coalesce(v_p ->> 'sido', sido),
          sigungu = coalesce(v_p ->> 'sigungu', sigungu),
          holes_total = coalesce((v_p ->> 'holes_total')::int, holes_total)
        where id = v_s.venue_id;
      when 'close_venue' then
        update public.golf_venues set status = 'closed' where id = v_s.venue_id;
    end case;
    update public.golf_venues set verified = true where id = v_s.venue_id;
  end if;

  update public.golf_course_suggestions
  set status = case when p_approve then 'approved' else 'rejected' end, reviewed_at = now()
  where id = p_suggestion_id;
  insert into public.audit_logs (club_id, actor_id, action, target, before, after)
  values (null, null, 'golf.suggestion.review', 'golf_course_suggestion:' || p_suggestion_id::text,
    jsonb_build_object('kind', v_s.kind, 'payload', v_p),
    jsonb_build_object('approved', p_approve));
end;
$$;

revoke all on function public.review_golf_suggestion(uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.review_golf_suggestion(uuid, boolean) to service_role;

-- ══════════════════════════════════════════════════════════════
-- 6. submit_golf_round: hole_pars 스냅샷
-- ══════════════════════════════════════════════════════════════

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
  v_snap int[] := null;
  v_front_pars int[];
  v_back_pars int[];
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

    -- 저장 시점 홀 파 스냅샷 (클럽 override > 마스터)
    select h.hole_pars into v_front_pars
    from public.get_course_holes(v_front, v_club) h;
    if v_back is not null then
      select h.hole_pars into v_back_pars
      from public.get_course_holes(v_back, v_club) h;
      if v_front_pars is not null and v_back_pars is not null then
        v_snap := v_front_pars || v_back_pars;
      end if;
    else
      v_snap := v_front_pars;
    end if;
    if v_snap is not null and not public.golf_hole_pars_ok(v_holes, v_par, v_snap) then
      v_snap := null;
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
    if v_score ? 'hole_scores' then
      if jsonb_typeof(v_score->'hole_scores') is distinct from 'array' then
        raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
      end if;
      v_hole_scores := public.golf_parse_int_array(v_score->'hole_scores');
      if not public.golf_hole_scores_ok(v_holes, v_gross, v_hole_scores) then
        raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
      end if;
    end if;

    insert into public.match_participants(match_id, user_id, side, result)
    values (v_match, v_user, 1, null);

    insert into public.golf_scores(
      match_id, user_id, gross, hole_scores, mulligans_used
    ) values (v_match, v_user, v_gross, v_hole_scores, v_mulligans);
  end loop;

  insert into public.golf_rounds(
    match_id, round_kind, course_name, holes, par, course_rating, slope_rating,
    venue_id, front_course_id, back_course_id, hole_pars
  ) values (
    v_match, v_kind, v_course, v_holes, v_par, v_course_rating, v_slope_rating,
    v_venue, v_front, v_back, v_snap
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

revoke all on function public.submit_golf_round(jsonb) from public, anon, authenticated;
grant execute on function public.submit_golf_round(jsonb) to authenticated;

-- ══════════════════════════════════════════════════════════════
-- 7. 계정 병합 대상에 새 테이블 열 추가
-- ══════════════════════════════════════════════════════════════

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
    ('club_subscriptions', 'payer_user_id')
$$;

revoke execute on function public.merge_member_reference_targets()
  from public, anon, authenticated;

-- ══════════════════════════════════════════════════════════════
-- 8. 시드: 세종레이캐슬 · 스프링힐스 · 아도니스
--    golf_name_norm 매칭, 없으면 NOTICE 후 건너뜀. 테스트A/B 미변경.
-- ══════════════════════════════════════════════════════════════

create or replace function public._golf_seed_find_venue(p_norms text[])
returns uuid
language plpgsql
stable
set search_path = public
as $$
declare
  v_id uuid;
begin
  select v.id into v_id
  from public.golf_venues v
  where v.kind = 'field'
    and v.status = 'open'
    and (
      v.name_norm = any (p_norms)
      or exists (
        select 1 from unnest(p_norms) n
        where v.name_norm like '%' || n || '%'
      )
    )
  order by
    case when v.name_norm = any (p_norms) then 0 else 1 end,
    v.updated_at desc
  limit 1;
  return v_id;
end;
$$;

revoke all on function public._golf_seed_find_venue(text[])
  from public, anon, authenticated;

-- 세종레이캐슬: cross_checked + verified
do $$
declare
  v_venue_id uuid;
  v_name text;
  v_matched int := 0;
  r record;
begin
  v_venue_id := public._golf_seed_find_venue(array['세종레이캐슬', '레이캐슬']);
  if v_venue_id is null then
    raise notice 'golf hole seed: venue not found (세종레이캐슬/레이캐슬) — skipped';
  else
    select name into v_name from public.golf_venues where id = v_venue_id;
    raise notice 'golf hole seed: matched venue % (%)', v_venue_id, v_name;

    for r in
      select * from (values
        ('세종', 0, array[4,5,3,4,5,4,4,3,4]::int[], array[17,1,5,7,3,9,13,15,11]::int[]),
        ('레이', 1, array[4,4,5,4,3,5,4,3,4]::int[], array[18,2,10,4,12,14,8,6,16]::int[]),
        ('캐슬', 2, array[4,4,3,5,4,3,4,4,5]::int[], array[17,13,9,1,11,15,7,5,3]::int[])
      ) as t(course_name, sort_n, pars, hcs)
    loop
      insert into public.golf_venue_courses (
        venue_id, name, holes, par, hole_pars, hole_handicaps, sort,
        status, verified, hole_source, hole_confidence
      ) values (
        v_venue_id, r.course_name, 9, 36, r.pars, r.hcs, r.sort_n,
        'active', true, 'golfpass:2026-12-15', 'cross_checked'
      )
      on conflict (venue_id, name) do update
        set holes = 9, par = 36,
            hole_pars = excluded.hole_pars,
            hole_handicaps = excluded.hole_handicaps,
            sort = excluded.sort, status = 'active', verified = true,
            hole_source = excluded.hole_source,
            hole_confidence = excluded.hole_confidence
      where public.golf_venue_courses.name in ('세종', '레이', '캐슬');
      v_matched := v_matched + 1;
    end loop;

    update public.golf_venues
    set verified = true, holes_total = coalesce(holes_total, 27)
    where id = v_venue_id;
    raise notice 'golf hole seed: raycastle upserted % courses on %', v_matched, v_name;
  end if;
end;
$$;

-- 스프링힐스CC: single_source, verified=false
do $$
declare
  v_venue_id uuid;
  v_name text;
begin
  v_venue_id := public._golf_seed_find_venue(array['스프링힐스']);
  if v_venue_id is null then
    raise notice 'golf hole seed: venue not found (스프링힐스) — skipped';
  else
    select name into v_name from public.golf_venues where id = v_venue_id;
    raise notice 'golf hole seed: matched venue % (%)', v_venue_id, v_name;

    insert into public.golf_venue_courses (
      venue_id, name, holes, par, hole_pars, sort,
      status, verified, hole_source, hole_confidence
    ) values (
      v_venue_id, '전체', 9, 36,
      array[4,4,4,3,5,5,4,3,4], 0,
      'active', false, 'golfpass:2026-12-15', 'single_source'
    )
    on conflict (venue_id, name) do update
      set holes = 9, par = 36,
          hole_pars = excluded.hole_pars,
          sort = excluded.sort, status = 'active',
          verified = false,
          hole_source = excluded.hole_source,
          hole_confidence = excluded.hole_confidence
    where public.golf_venue_courses.name = '전체';

    update public.golf_venues
    set holes_total = coalesce(holes_total, 9)
    where id = v_venue_id;
    raise notice 'golf hole seed: springhills upserted on %', v_name;
  end if;
end;
$$;

-- 아도니스CC: 중만 파 시드(single_source). 동·서·대중은 이름만(hole_pars null 허용)
do $$
declare
  v_venue_id uuid;
  v_name text;
  r record;
begin
  v_venue_id := public._golf_seed_find_venue(array['아도니스']);
  if v_venue_id is null then
    raise notice 'golf hole seed: venue not found (아도니스) — skipped';
  else
    select name into v_name from public.golf_venues where id = v_venue_id;
    raise notice 'golf hole seed: matched venue % (%)', v_venue_id, v_name;

    insert into public.golf_venue_courses (
      venue_id, name, holes, par, hole_pars, sort,
      status, verified, hole_source, hole_confidence
    ) values (
      v_venue_id, '중', 9, 36,
      array[4,4,3,4,5,4,4,3,5], 0,
      'active', false, 'golfpass:2026-12-15', 'single_source'
    )
    on conflict (venue_id, name) do update
      set holes = 9, par = 36,
          hole_pars = excluded.hole_pars,
          sort = excluded.sort, status = 'active',
          verified = false,
          hole_source = excluded.hole_source,
          hole_confidence = excluded.hole_confidence
    where public.golf_venue_courses.name = '중';

    for r in
      select * from (values
        ('동', 1),
        ('서', 2),
        ('대중', 3)
      ) as t(course_name, sort_n)
    loop
      insert into public.golf_venue_courses (
        venue_id, name, holes, par, hole_pars, sort,
        status, verified, hole_source, hole_confidence
      ) values (
        v_venue_id, r.course_name, 9, 36, null, r.sort_n,
        'active', false, null, null
      )
      on conflict (venue_id, name) do update
        set holes = 9, par = 36,
            hole_pars = case
              when public.golf_venue_courses.verified then public.golf_venue_courses.hole_pars
              else null
            end,
            sort = excluded.sort,
            status = 'active',
            verified = case
              when public.golf_venue_courses.verified then true
              else false
            end
      where public.golf_venue_courses.name in ('동', '서', '대중');
    end loop;

    update public.golf_venues
    set holes_total = coalesce(holes_total, 36)
    where id = v_venue_id;
    raise notice 'golf hole seed: adonis upserted on %', v_name;
  end if;
end;
$$;

drop function if exists public._golf_seed_find_venue(text[]);

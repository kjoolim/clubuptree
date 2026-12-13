-- T-048a: 골프 스코어카드 (hole_pars · hole_scores 검증 · 수정 RPC)
-- FR-B10·B14, SCR-203·204·438b. main tip 0086 다음 = 0087.

-- ── 1. hole_pars 열 + 검증 헬퍼 ──────────────────────────────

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
      and p_pars <@ array[3, 4, 5]::int[]
      and (select coalesce(sum(x), 0) from unnest(p_pars) t(x)) = p_par
    );
$$;

revoke all on function public.golf_hole_pars_ok(int, int, int[])
  from public, anon, authenticated;

alter table public.golf_venue_courses
  add column if not exists hole_pars int[];

alter table public.golf_venue_courses
  drop constraint if exists golf_venue_courses_hole_pars_ok;

alter table public.golf_venue_courses
  add constraint golf_venue_courses_hole_pars_ok
  check (public.golf_hole_pars_ok(holes, par, hole_pars));

-- hole_scores: 길이=holes, 각 1~15, 합=gross (null 허용)
create or replace function public.golf_hole_scores_ok(
  p_holes int,
  p_gross int,
  p_scores int[]
)
returns boolean
language sql
immutable
as $$
  select p_scores is null
    or (
      p_holes in (9, 18)
      and cardinality(p_scores) = p_holes
      and not exists (
        select 1 from unnest(p_scores) t(x)
        where x is null or x < 1 or x > 15
      )
      and (select coalesce(sum(x), 0) from unnest(p_scores) t(x)) = p_gross
    );
$$;

revoke all on function public.golf_hole_scores_ok(int, int, int[])
  from public, anon, authenticated;

-- jsonb 배열 → int[] (비배열·비숫자면 null 반환하지 않고 호출측에서 검증 실패)
create or replace function public.golf_parse_int_array(p jsonb)
returns int[]
language sql
immutable
as $$
  select case
    when p is null or jsonb_typeof(p) is distinct from 'array' then null
    when jsonb_array_length(p) = 0 then '{}'::int[]
    else (
      select array_agg((e)::int order by ord)
      from jsonb_array_elements_text(p) with ordinality as t(e, ord)
    )
  end;
$$;

revoke all on function public.golf_parse_int_array(jsonb)
  from public, anon, authenticated;

-- ── 2. search_golf_venues: courses에 hole_pars 포함 ──────────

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
        jsonb_build_object(
          'id', c.id,
          'name', c.name,
          'holes', c.holes,
          'par', c.par,
          'verified', c.verified,
          'hole_pars', to_jsonb(c.hole_pars)
        )
        order by c.sort, c.name
      )
      from public.golf_venue_courses c
      where c.venue_id = h.id and c.status = 'active'
    ), '[]'::jsonb),
    h.is_used
  from hits h
  order by h.is_used desc, h.near_rank, h.sim desc, h.name
  limit v_limit;
end;
$$;

revoke all on function public.search_golf_venues(text, text, uuid, boolean, int)
  from public, anon, authenticated;
grant execute on function public.search_golf_venues(text, text, uuid, boolean, int)
  to authenticated;

-- ── 3. add_golf_courses + suggest + review (hole_pars) ─────────

create or replace function public.add_golf_courses(p_venue_id uuid, p_courses jsonb)
returns uuid[]
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_venue public.golf_venues;
  v_item jsonb;
  v_ord bigint;
  v_name text;
  v_holes int;
  v_par int;
  v_pars int[];
  v_names text[] := '{}';
  v_id uuid;
  v_ids uuid[] := '{}';
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if not public.golf_is_any_club_admin() then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  select * into v_venue from public.golf_venues where id = p_venue_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_venue.kind <> 'field' or v_venue.status <> 'open' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001', detail = 'venue';
  end if;
  if exists (select 1 from public.golf_venue_courses where venue_id = p_venue_id and status = 'active') then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001', detail = 'has_courses';
  end if;
  if jsonb_typeof(p_courses) is distinct from 'array'
     or jsonb_array_length(p_courses) not between 1 and 8 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001', detail = 'courses';
  end if;

  for v_item, v_ord in select e, o from jsonb_array_elements(p_courses) with ordinality as t(e, o) loop
    v_name := btrim(coalesce(v_item ->> 'name', ''));
    v_holes := case when jsonb_typeof(v_item -> 'holes') = 'number' then (v_item ->> 'holes')::int end;
    v_par := case when jsonb_typeof(v_item -> 'par') = 'number' then (v_item ->> 'par')::int end;
    v_pars := null;
    if v_item ? 'hole_pars' then
      if jsonb_typeof(v_item -> 'hole_pars') is distinct from 'array' then
        raise exception 'VALIDATION_FAILED' using errcode = 'P0001', detail = 'hole_pars';
      end if;
      v_pars := public.golf_parse_int_array(v_item -> 'hole_pars');
      if not public.golf_hole_pars_ok(v_holes, v_par, v_pars) then
        raise exception 'VALIDATION_FAILED' using errcode = 'P0001', detail = 'hole_pars';
      end if;
    end if;
    if not coalesce(public.golf_course_valid(v_name, v_holes, v_par), false)
       or lower(v_name) = any (v_names) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001', detail = 'courses';
    end if;
    v_names := v_names || lower(v_name);

    insert into public.golf_venue_courses (
      venue_id, name, holes, par, hole_pars, sort, status, verified, created_by
    )
    values (
      p_venue_id, v_name, v_holes, v_par, v_pars, v_ord::int - 1, 'active', false, v_uid
    )
    on conflict (venue_id, name) do update
      set holes = excluded.holes, par = excluded.par, hole_pars = excluded.hole_pars,
          sort = excluded.sort, status = 'active', verified = false, created_by = excluded.created_by
    returning id into v_id;
    v_ids := v_ids || v_id;
  end loop;

  perform public.golf_contrib_log('golf.courses.add', 'golf_venue:' || p_venue_id::text,
    jsonb_build_object('courses', p_courses));
  return v_ids;
end;
$$;

revoke all on function public.add_golf_courses(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.add_golf_courses(uuid, jsonb) to authenticated;

create or replace function public.suggest_golf_course_change(p_venue_id uuid, p_kind text, p_payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_venue public.golf_venues;
  v_course public.golf_venue_courses;
  v_p jsonb := coalesce(p_payload, '{}'::jsonb);
  v_note text := nullif(btrim(coalesce(v_p ->> 'note', '')), '');
  v_out jsonb;
  v_name text;
  v_holes int;
  v_par int;
  v_pars int[];
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from public.club_members m
    where m.user_id = v_uid and m.status = 'active' and public.is_club_member(m.club_id)
  ) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  select * into v_venue from public.golf_venues where id = p_venue_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if jsonb_typeof(v_p) <> 'object' or char_length(coalesce(v_note, '')) > 200 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001', detail = 'payload';
  end if;

  if p_kind in ('rename', 'par', 'archive', 'hole_pars') then
    select * into v_course from public.golf_venue_courses
    where id = case when (v_p ->> 'course_id') ~* '^[0-9a-f-]{36}$' then (v_p ->> 'course_id')::uuid end
      and venue_id = p_venue_id and status = 'active';
    if not found then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001', detail = 'course_id';
    end if;
  end if;
  v_name := btrim(coalesce(v_p ->> 'name', ''));
  v_holes := case when jsonb_typeof(v_p -> 'holes') = 'number' then (v_p ->> 'holes')::int end;
  v_par := case when jsonb_typeof(v_p -> 'par') = 'number' then (v_p ->> 'par')::int end;
  v_pars := null;
  if v_p ? 'hole_pars' then
    if jsonb_typeof(v_p -> 'hole_pars') is distinct from 'array' then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001', detail = 'hole_pars';
    end if;
    v_pars := public.golf_parse_int_array(v_p -> 'hole_pars');
  end if;

  case p_kind
    when 'add_course' then
      if not coalesce(public.golf_course_valid(v_name, v_holes, v_par), false)
         or exists (select 1 from public.golf_venue_courses
                    where venue_id = p_venue_id and status = 'active' and lower(name) = lower(v_name)) then
        raise exception 'VALIDATION_FAILED' using errcode = 'P0001', detail = 'course';
      end if;
      if v_pars is not null and not public.golf_hole_pars_ok(v_holes, v_par, v_pars) then
        raise exception 'VALIDATION_FAILED' using errcode = 'P0001', detail = 'hole_pars';
      end if;
      v_out := jsonb_strip_nulls(jsonb_build_object(
        'name', v_name, 'holes', v_holes, 'par', v_par, 'hole_pars', to_jsonb(v_pars)
      ));
    when 'rename' then
      if char_length(v_name) not between 1 and 20 or v_name = v_course.name
         or exists (select 1 from public.golf_venue_courses
                    where venue_id = p_venue_id and id <> v_course.id and lower(name) = lower(v_name)) then
        raise exception 'VALIDATION_FAILED' using errcode = 'P0001', detail = 'name';
      end if;
      v_out := jsonb_build_object('course_id', v_course.id, 'from', v_course.name, 'name', v_name);
    when 'par' then
      if not coalesce(public.golf_course_valid(v_course.name, v_course.holes, v_par), false)
         or v_par = v_course.par then
        raise exception 'VALIDATION_FAILED' using errcode = 'P0001', detail = 'par';
      end if;
      -- 파만 바꾸면 기존 hole_pars는 합이 안 맞을 수 있어 제안 시 비움(별도 hole_pars 제안)
      v_out := jsonb_build_object('course_id', v_course.id, 'from', v_course.par, 'par', v_par);
    when 'hole_pars' then
      if v_pars is null
         or not public.golf_hole_pars_ok(v_course.holes, v_course.par, v_pars)
         or v_pars is not distinct from v_course.hole_pars then
        raise exception 'VALIDATION_FAILED' using errcode = 'P0001', detail = 'hole_pars';
      end if;
      v_out := jsonb_build_object(
        'course_id', v_course.id,
        'from', to_jsonb(v_course.hole_pars),
        'hole_pars', to_jsonb(v_pars)
      );
    when 'archive' then
      v_out := jsonb_build_object('course_id', v_course.id, 'name', v_course.name);
    when 'venue_info' then
      v_out := jsonb_strip_nulls(jsonb_build_object(
        'name', nullif(v_name, ''),
        'sido', nullif(btrim(coalesce(v_p ->> 'sido', '')), ''),
        'sigungu', nullif(btrim(coalesce(v_p ->> 'sigungu', '')), ''),
        'holes_total', case when jsonb_typeof(v_p -> 'holes_total') = 'number' then (v_p ->> 'holes_total')::int end
      ));
      if v_out = '{}'::jsonb
         or char_length(coalesce(v_out ->> 'name', 'x')) not between 1 and 60
         or char_length(coalesce(v_out ->> 'sido', '')) > 20
         or char_length(coalesce(v_out ->> 'sigungu', '')) > 20
         or coalesce((v_out ->> 'holes_total')::int, 1) not between 1 and 99 then
        raise exception 'VALIDATION_FAILED' using errcode = 'P0001', detail = 'venue_info';
      end if;
    when 'close_venue' then
      if v_venue.status <> 'open' then
        raise exception 'VALIDATION_FAILED' using errcode = 'P0001', detail = 'status';
      end if;
      v_out := '{}'::jsonb;
    else
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001', detail = 'kind';
  end case;
  if v_note is not null then
    v_out := v_out || jsonb_build_object('note', v_note);
  end if;

  perform public.golf_contrib_log('golf.suggestion.add', 'golf_venue:' || p_venue_id::text,
    jsonb_build_object('kind', p_kind, 'payload', v_out));
  insert into public.golf_course_suggestions (venue_id, kind, payload, created_by)
  values (p_venue_id, p_kind, v_out, v_uid)
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.suggest_golf_course_change(uuid, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.suggest_golf_course_change(uuid, text, jsonb) to authenticated;

-- golf_course_suggestions.kind check: hole_pars 추가 (인라인 check 이름 가변)
do $$
declare
  v_con text;
begin
  select c.conname into v_con
  from pg_constraint c
  join pg_class t on t.oid = c.conrelid
  join pg_namespace n on n.oid = t.relnamespace
  where n.nspname = 'public'
    and t.relname = 'golf_course_suggestions'
    and c.contype = 'c'
    and pg_get_constraintdef(c.oid) like '%add_course%'
    and pg_get_constraintdef(c.oid) like '%kind%'
  limit 1;
  if v_con is not null then
    execute format('alter table public.golf_course_suggestions drop constraint %I', v_con);
  end if;
end $$;

alter table public.golf_course_suggestions
  add constraint golf_course_suggestions_kind_check
  check (kind in (
    'add_course', 'rename', 'par', 'hole_pars', 'archive', 'venue_info', 'close_venue'
  ));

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
        select coalesce(max(sort) + 1, 0) into v_sort
        from public.golf_venue_courses where venue_id = v_s.venue_id;
        insert into public.golf_venue_courses (
          venue_id, name, holes, par, hole_pars, sort, status, verified, created_by
        )
        values (
          v_s.venue_id, v_p ->> 'name', (v_p ->> 'holes')::int, (v_p ->> 'par')::int,
          v_pars, v_sort, 'active', true, v_s.created_by
        )
        on conflict (venue_id, name) do update
          set holes = excluded.holes, par = excluded.par, hole_pars = excluded.hole_pars,
              sort = excluded.sort, status = 'active', verified = true;
      when 'rename' then
        if exists (select 1 from public.golf_venue_courses
                   where venue_id = v_s.venue_id and id <> (v_p ->> 'course_id')::uuid
                     and lower(name) = lower(v_p ->> 'name')) then
          raise exception 'VALIDATION_FAILED' using errcode = 'P0001', detail = 'name';
        end if;
        update public.golf_venue_courses set name = v_p ->> 'name', verified = true
        where id = (v_p ->> 'course_id')::uuid;
      when 'par' then
        update public.golf_venue_courses
        set par = (v_p ->> 'par')::int, hole_pars = null, verified = true
        where id = (v_p ->> 'course_id')::uuid;
      when 'hole_pars' then
        v_pars := public.golf_parse_int_array(v_p -> 'hole_pars');
        update public.golf_venue_courses
        set hole_pars = v_pars, verified = true
        where id = (v_p ->> 'course_id')::uuid;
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

-- ── 4. submit_golf_round: hole_scores 검증 ───────────────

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


revoke all on function public.submit_golf_round(jsonb) from public, anon, authenticated;
grant execute on function public.submit_golf_round(jsonb) to authenticated;

-- ── 5. edit_golf_scores (확정 전 입력자·동반자 / 확정 후 운영진·사유) ──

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
    -- 확정 전: 입력자 또는 동반자(참가자)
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

  -- 기존 참가자만 수정 (추가·삭제 없음)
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

    update public.golf_scores
    set gross = v_gross,
        hole_scores = v_holes,
        mulligans_used = v_mulligans
    where match_id = v_match.id and user_id = v_user;

    v_after := v_after || jsonb_build_array(jsonb_build_object(
      'user_id', v_user, 'gross', v_gross, 'hole_scores', to_jsonb(v_holes),
      'mulligans_used', v_mulligans
    ));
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


-- 확정 경기 수정: 골프면 edit_golf_scores로 위임 (사유 필수)
create or replace function public.edit_confirmed_match(
  p_match_id uuid,
  p_payload jsonb,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_match public.matches%rowtype;
  v_settings public.club_settings%rowtype;
  v_before jsonb;
  v_set jsonb;
  v_set_no int := 0;
  v_s1 int;
  v_s2 int;
  v_w1 int := 0;
  v_w2 int := 0;
  v_winner int;
  v_sets_before jsonb;
begin
  if v_uid is null then
    raise exception 'UNAUTHORIZED' using errcode = 'P0001';
  end if;
  if p_match_id is null or p_payload is null or nullif(trim(coalesce(p_reason, '')), '') is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select * into v_match from public.matches where id = p_match_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_match.status is distinct from 'confirmed' then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(v_match.club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  if v_match.sport = 'golf' then
    if jsonb_typeof(p_payload->'scores') is distinct from 'array' then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    -- 잠금 해제 후 위임 (edit_golf_scores가 다시 lock)
    perform public.edit_golf_scores(p_match_id, p_payload->'scores', p_reason);
    return;
  end if;

  if v_match.sport is distinct from 'jokgu' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_payload->'sets') is distinct from 'array' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select * into v_settings from public.club_settings where club_id = v_match.club_id;

  select coalesce(jsonb_agg(
    jsonb_build_object('set_no', js.set_no, 's1', js.side1, 's2', js.side2)
    order by js.set_no
  ), '[]'::jsonb)
  into v_sets_before
  from public.jokgu_sets js
  where js.match_id = v_match.id;

  v_before := jsonb_build_object(
    'status', v_match.status,
    'sets', v_sets_before,
    'participants', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'user_id', mp.user_id, 'side', mp.side, 'result', mp.result
      )), '[]'::jsonb)
      from public.match_participants mp where mp.match_id = v_match.id
    )
  );

  delete from public.jokgu_sets where match_id = v_match.id;
  for v_set in select * from jsonb_array_elements(p_payload->'sets')
  loop
    v_set_no := v_set_no + 1;
    v_s1 := (v_set->>'s1')::int;
    v_s2 := (v_set->>'s2')::int;
    if not public._jokgu_set_complete(
      v_s1, v_s2, v_settings.jokgu_points_per_set, v_settings.jokgu_deuce_cap
    ) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    if v_s1 > v_s2 then v_w1 := v_w1 + 1; else v_w2 := v_w2 + 1; end if;
    insert into public.jokgu_sets(match_id, set_no, side1, side2)
    values (v_match.id, v_set_no, v_s1, v_s2);
  end loop;

  if v_w1 < v_settings.jokgu_sets_to_win and v_w2 < v_settings.jokgu_sets_to_win then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  v_winner := case when v_w1 > v_w2 then 1 else 2 end;

  update public.match_participants
  set result = case when side = v_winner then 1 else 0 end
  where match_id = v_match.id;

  if nullif(p_payload->>'played_at', '') is not null then
    update public.matches
    set played_at = (p_payload->>'played_at')::timestamptz
    where id = v_match.id;
  end if;

  insert into public.audit_logs (club_id, actor_id, action, target, before, after)
  values (
    v_match.club_id,
    v_uid,
    'match.edit_confirmed',
    jsonb_build_object('match_id', v_match.id, 'reason', trim(p_reason)),
    v_before,
    jsonb_build_object(
      'sets', p_payload->'sets',
      'played_at', coalesce(p_payload->>'played_at', v_match.played_at::text)
    )
  );

  perform public.rebuild_ratings(v_match.club_id, 'elo');
end;
$$;

revoke all on function public.edit_confirmed_match(uuid, jsonb, text)
  from public, anon, authenticated;
grant execute on function public.edit_confirmed_match(uuid, jsonb, text) to authenticated;


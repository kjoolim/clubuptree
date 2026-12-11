-- T-049a: 코스 정보 등록·골프장 직접 추가·수정 제안·운영팀 승인 (FR-B29, SCR-438b, 05_API §2.0a)
-- 코스가 없는 골프장은 운영진이 바로 등록하고(확인 전), 코스가 있으면 수정 제안만 받는다.
-- 승인은 운영팀(service role)이 scripts/golf-venues/review.ts로 한다. 관리 화면은 P1.
-- 등록·추가·제안은 사람마다 하루(한국 날짜) 10건까지. 건수는 audit_logs의 golf.* 기록으로 센다.

create index audit_logs_golf_contrib_idx on public.audit_logs (actor_id, created_at)
  where action in ('golf.courses.add', 'golf.venue.add', 'golf.suggestion.add');

-- 하루 10건 제한(FR-B29 ④). 넘으면 RATE_LIMITED. 통과하면 기록을 남겨 다음 호출이 센다
create or replace function public.golf_contrib_log(p_action text, p_target text, p_after jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_day_start timestamptz := date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul';
begin
  perform pg_advisory_xact_lock(hashtext('golf_contrib:' || v_uid::text));
  if (
    select count(*)
    from public.audit_logs
    where actor_id = v_uid
      and action in ('golf.courses.add', 'golf.venue.add', 'golf.suggestion.add')
      and created_at >= v_day_start
  ) >= 10 then
    raise exception 'RATE_LIMITED' using errcode = 'P0001';
  end if;
  insert into public.audit_logs (club_id, actor_id, action, target, after)
  values (null, v_uid, p_action, p_target, p_after);
end;
$$;

revoke all on function public.golf_contrib_log(text, text, jsonb) from public, anon, authenticated;

-- 코스 한 줄 검증: 이름 1–20자, 9홀(파 27–40) 또는 18홀(파 54–80)
create or replace function public.golf_course_valid(p_name text, p_holes int, p_par int)
returns boolean
language sql
immutable
as $$
  select char_length(coalesce(p_name, '')) between 1 and 20
    and (
      (p_holes = 9 and p_par between 27 and 40)
      or (p_holes = 18 and p_par between 54 and 80)
    );
$$;

revoke all on function public.golf_course_valid(text, int, int) from public, anon, authenticated;

-- 어느 클럽이든 운영진이면 true (is_club_admin으로 판정)
create or replace function public.golf_is_any_club_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.club_members m
    where m.user_id = auth.uid() and m.status = 'active' and public.is_club_admin(m.club_id)
  );
$$;

revoke all on function public.golf_is_any_club_admin() from public, anon, authenticated;

-- FR-B29 ①: 코스가 하나도 없는 골프장에 코스 등록. 바로 모든 클럽이 쓰고 '확인 전'(verified=false)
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
    if not coalesce(public.golf_course_valid(v_name, v_holes, v_par), false)
       or lower(v_name) = any (v_names) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001', detail = 'courses';
    end if;
    v_names := v_names || lower(v_name);

    insert into public.golf_venue_courses (venue_id, name, holes, par, sort, status, verified, created_by)
    values (p_venue_id, v_name, v_holes, v_par, v_ord::int - 1, 'active', false, v_uid)
    on conflict (venue_id, name) do update
      set holes = excluded.holes, par = excluded.par, sort = excluded.sort,
          status = 'active', verified = false, created_by = excluded.created_by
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

-- FR-B29 ③: 목록에 없는 골프장 직접 추가. source='user', 확인 전.
-- 같은 정리 이름·시군구(끝의 시/군/구 무시)가 이미 있으면 DUPLICATE, detail에 그 골프장 id
create or replace function public.add_golf_venue(p_venue jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_name text := btrim(coalesce(p_venue ->> 'name', ''));
  v_kind text := p_venue ->> 'kind';
  v_sido text := nullif(btrim(coalesce(p_venue ->> 'sido', '')), '');
  v_sigungu text := nullif(btrim(coalesce(p_venue ->> 'sigungu', '')), '');
  v_holes int;
  v_existing uuid;
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if not public.golf_is_any_club_admin() then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_venue -> 'holes_total') = 'number' then
    v_holes := (p_venue ->> 'holes_total')::int;
  elsif coalesce(jsonb_typeof(p_venue -> 'holes_total'), 'null') <> 'null' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001', detail = 'holes_total';
  end if;
  if char_length(v_name) not between 1 and 60 or public.golf_name_norm(v_name) = '' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001', detail = 'name';
  end if;
  if v_kind is null or v_kind not in ('field', 'screen') then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001', detail = 'kind';
  end if;
  if v_sido is null or char_length(v_sido) > 20 or char_length(coalesce(v_sigungu, '')) > 20 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001', detail = 'region';
  end if;
  if (v_kind = 'field' and v_holes is null) or (v_holes is not null and v_holes not between 1 and 99) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001', detail = 'holes_total';
  end if;

  perform pg_advisory_xact_lock(hashtext('golf_venue:' || public.golf_name_norm(v_name)));
  select id into v_existing
  from public.golf_venues
  where name_norm = public.golf_name_norm(v_name)
    and status = 'open'
    and regexp_replace(coalesce(sigungu, ''), '(시|군|구)$', '')
      = regexp_replace(coalesce(v_sigungu, ''), '(시|군|구)$', '')
  limit 1;
  if v_existing is not null then
    raise exception 'DUPLICATE' using errcode = 'P0001', detail = v_existing::text;
  end if;

  insert into public.golf_venues (source, source_key, kind, name, sido, sigungu, holes_total, verified, created_by)
  values ('user', null, v_kind, v_name, v_sido, v_sigungu, v_holes, false, v_uid)
  returning id into v_id;

  perform public.golf_contrib_log('golf.venue.add', 'golf_venue:' || v_id::text,
    jsonb_build_object('name', v_name, 'kind', v_kind, 'sido', v_sido, 'sigungu', v_sigungu, 'holes_total', v_holes));
  return v_id;
end;
$$;

revoke all on function public.add_golf_venue(jsonb) from public, anon, authenticated;
grant execute on function public.add_golf_venue(jsonb) to authenticated;

-- FR-B29 ②: 코스가 이미 있으면 회원은 수정 제안만. 운영팀이 review_golf_suggestion으로 승인
-- kind별 payload: add_course {name,holes,par} / rename {course_id,name} / par {course_id,par}
--   / archive {course_id} / venue_info {name?,sido?,sigungu?,holes_total?} / close_venue {}. 모두 note(200자) 선택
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

  if p_kind in ('rename', 'par', 'archive') then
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

  case p_kind
    when 'add_course' then
      if not coalesce(public.golf_course_valid(v_name, v_holes, v_par), false)
         or exists (select 1 from public.golf_venue_courses
                    where venue_id = p_venue_id and status = 'active' and lower(name) = lower(v_name)) then
        raise exception 'VALIDATION_FAILED' using errcode = 'P0001', detail = 'course';
      end if;
      v_out := jsonb_build_object('name', v_name, 'holes', v_holes, 'par', v_par);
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
      v_out := jsonb_build_object('course_id', v_course.id, 'from', v_course.par, 'par', v_par);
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

revoke all on function public.suggest_golf_course_change(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.suggest_golf_course_change(uuid, text, jsonb) to authenticated;

-- 운영팀 승인·거절 (service role만). 승인하면 반영하고 그 골프장·코스를 '확인됨'으로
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
        select coalesce(max(sort) + 1, 0) into v_sort from public.golf_venue_courses where venue_id = v_s.venue_id;
        insert into public.golf_venue_courses (venue_id, name, holes, par, sort, status, verified, created_by)
        values (v_s.venue_id, v_p ->> 'name', (v_p ->> 'holes')::int, (v_p ->> 'par')::int, v_sort, 'active', true, v_s.created_by)
        on conflict (venue_id, name) do update
          set holes = excluded.holes, par = excluded.par, sort = excluded.sort, status = 'active', verified = true;
      when 'rename' then
        if exists (select 1 from public.golf_venue_courses
                   where venue_id = v_s.venue_id and id <> (v_p ->> 'course_id')::uuid
                     and lower(name) = lower(v_p ->> 'name')) then
          raise exception 'VALIDATION_FAILED' using errcode = 'P0001', detail = 'name';
        end if;
        update public.golf_venue_courses set name = v_p ->> 'name', verified = true
        where id = (v_p ->> 'course_id')::uuid;
      when 'par' then
        update public.golf_venue_courses set par = (v_p ->> 'par')::int, verified = true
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

revoke all on function public.review_golf_suggestion(uuid, boolean) from public, anon, authenticated;
grant execute on function public.review_golf_suggestion(uuid, boolean) to service_role;

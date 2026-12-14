-- CLU-181: 운영진 엑셀 일괄 스코어카드 저장 + 클럽 코스 override par 허용
-- FR-B13 확장. submit_bulk_scorecard · upsert_club_course_override(p_par)
-- migration 0106 (main 0105+1). 0105 수정 금지.

-- ══════════════════════════════════════════════════════════════
-- 1. club_course_overrides.par (홀 합). 마스터 course.par와 달라도 클럽 수정 가능
-- ══════════════════════════════════════════════════════════════

alter table public.club_course_overrides
  add column if not exists par int;

comment on column public.club_course_overrides.par is
  '클럽 덮어쓰기 홀 파 합. null이면 get_course_holes가 마스터 par 사용.';

-- get_course_holes: override par 우선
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
        coalesce(v_ov.par, v_course.par),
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

revoke all on function public.get_course_holes(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.get_course_holes(uuid, uuid) to authenticated;

-- upsert: p_par 허용. 없으면 마스터 par로 검증(기존). 있으면면 그 합으로 검증·저장.
drop function if exists public.upsert_club_course_override(uuid, uuid, int[], int[]);

create function public.upsert_club_course_override(
  p_club_id uuid,
  p_course_id uuid,
  p_hole_pars int[],
  p_hole_handicaps int[] default null,
  p_par int default null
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
  v_par int;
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

  v_par := coalesce(p_par, v_course.par);
  if not public.golf_hole_pars_ok(v_course.holes, v_par, p_hole_pars) then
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
      'hole_handicaps', to_jsonb(v_prev.hole_handicaps),
      'par', v_prev.par
    );
  else
    v_before := jsonb_build_object(
      'hole_pars', to_jsonb(v_course.hole_pars),
      'hole_handicaps', to_jsonb(v_course.hole_handicaps),
      'par', v_course.par,
      'from_master', true
    );
  end if;

  insert into public.club_course_overrides (
    club_id, course_id, hole_pars, hole_handicaps, par, updated_by
  ) values (
    p_club_id, p_course_id, p_hole_pars, p_hole_handicaps, v_par, v_uid
  )
  on conflict (club_id, course_id) do update
    set hole_pars = excluded.hole_pars,
        hole_handicaps = excluded.hole_handicaps,
        par = excluded.par,
        updated_by = excluded.updated_by,
        updated_at = now()
  returning id into v_id;

  v_after := jsonb_build_object(
    'hole_pars', to_jsonb(p_hole_pars),
    'hole_handicaps', to_jsonb(p_hole_handicaps),
    'par', v_par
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

  if p_hole_pars is distinct from v_course.hole_pars
     or v_par is distinct from v_course.par then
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
          'par', v_par,
          'club_id', p_club_id
        )),
        v_uid
      );
    end if;
  end if;

  return v_id;
end;
$$;

comment on function public.upsert_club_course_override(uuid, uuid, int[], int[], int) is
  '클럽 운영진만. hole_pars 덮어쓰기. p_par로 마스터 par와 다른 합 허용. 제안 payload에 par 포함.';

revoke all on function public.upsert_club_course_override(uuid, uuid, int[], int[], int)
  from public, anon, authenticated;
grant execute on function public.upsert_club_course_override(uuid, uuid, int[], int[], int)
  to authenticated;

-- confirm_course_holes: p_par 전달 + 제안 payload에 par
drop function if exists public.confirm_course_holes(uuid, uuid, int[], int[]);

create function public.confirm_course_holes(
  p_club_id uuid,
  p_course_id uuid,
  p_hole_pars int[] default null,
  p_hole_handicaps int[] default null,
  p_par int default null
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
  v_par int;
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
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001', detail = 'hole_pars';
  end if;
  v_par := coalesce(p_par, v_course.par);
  if not public.golf_hole_pars_ok(v_course.holes, v_par, v_pars) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001', detail = 'hole_pars';
  end if;
  if not public.golf_hole_handicaps_ok(v_course.holes, v_handicaps) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001', detail = 'hole_handicaps';
  end if;

  if v_pars is distinct from v_course.hole_pars
     or v_handicaps is distinct from v_course.hole_handicaps
     or v_par is distinct from v_course.par then
    perform public.upsert_club_course_override(p_club_id, p_course_id, v_pars, v_handicaps, v_par);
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
      'par', v_par,
      'club_id', p_club_id,
      'confirm', true
    )),
    v_uid
  )
  returning id into v_id;

  return v_id;
end;
$$;

comment on function public.confirm_course_holes(uuid, uuid, int[], int[], int) is
  '운영진 홀 파 확인·제안. p_par로 마스터와 다른 합 허용.';

revoke all on function public.confirm_course_holes(uuid, uuid, int[], int[], int)
  from public, anon, authenticated;
grant execute on function public.confirm_course_holes(uuid, uuid, int[], int[], int)
  to authenticated;

-- ══════════════════════════════════════════════════════════════
-- 2. submit_bulk_scorecard — 엑셀/홀별 일괄 저장 (덮어쓰기)
-- ══════════════════════════════════════════════════════════════

create or replace function public.submit_bulk_scorecard(
  p_event_id uuid,
  p_payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_club uuid;
  v_kind text;
  v_course text;
  v_holes int;
  v_par int;
  v_overwrite boolean;
  v_played timestamptz;
  v_venue uuid;
  v_front uuid;
  v_back uuid;
  v_rows jsonb;
  v_row jsonb;
  v_user uuid;
  v_gross int;
  v_hole_scores jsonb;
  v_existing uuid;
  v_id uuid;
  v_saved uuid[] := '{}';
  v_overwritten int := 0;
  v_created int := 0;
  v_needs_overwrite boolean := false;
begin
  if v_uid is null then
    raise exception 'UNAUTHORIZED' using errcode = 'P0001';
  end if;
  if p_event_id is null or p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select e.club_id into v_club
  from public.events e
  where e.id = p_event_id;
  if v_club is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_member(v_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(v_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  v_kind := nullif(p_payload->>'round_kind', '');
  v_course := nullif(trim(p_payload->>'course_name'), '');
  v_holes := (p_payload->>'holes')::int;
  v_par := (p_payload->>'par')::int;
  v_overwrite := coalesce((p_payload->>'overwrite')::boolean, false);
  v_played := coalesce((p_payload->>'played_at')::timestamptz, now());
  v_venue := nullif(p_payload->>'venue_id', '')::uuid;
  v_front := nullif(p_payload->>'front_course_id', '')::uuid;
  v_back := nullif(p_payload->>'back_course_id', '')::uuid;
  v_rows := coalesce(p_payload->'rows', '[]'::jsonb);

  if v_kind is null or v_kind not in ('screen', 'field')
     or v_course is null or v_holes is null or v_holes not in (9, 18)
     or v_par is null or jsonb_typeof(v_rows) <> 'array'
     or jsonb_array_length(v_rows) < 1 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  -- 덮어쓰기 필요 여부 선검사
  for v_row in select * from jsonb_array_elements(v_rows)
  loop
    v_user := (v_row->>'user_id')::uuid;
    if v_user is null then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    if not exists (
      select 1 from public.event_rsvps r
      where r.event_id = p_event_id and r.user_id = v_user and r.status = 'going'
    ) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001', detail = 'not_going';
    end if;
    if not exists (
      select 1 from public.club_members cm
      where cm.club_id = v_club and cm.user_id = v_user
        and cm.status = 'active'
    ) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001', detail = 'not_member';
    end if;

    select m.id into v_existing
    from public.matches m
    join public.golf_scores gs on gs.match_id = m.id and gs.user_id = v_user
    where m.event_id = p_event_id
      and m.sport = 'golf'
      and m.status in ('pending', 'confirmed')
    order by m.created_at desc
    limit 1;

    if v_existing is not null and not v_overwrite then
      v_needs_overwrite := true;
    end if;
  end loop;

  if v_needs_overwrite then
    raise exception 'NEED_OVERWRITE' using errcode = 'P0001';
  end if;

  for v_row in select * from jsonb_array_elements(v_rows)
  loop
    v_user := (v_row->>'user_id')::uuid;
    v_gross := (v_row->>'gross')::int;
    if v_gross is null or v_gross < 18 or v_gross > 200 then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001', detail = 'gross';
    end if;
    v_hole_scores := case
      when v_row ? 'hole_scores' and jsonb_typeof(v_row->'hole_scores') = 'array'
        then v_row->'hole_scores'
      else null
    end;
    if v_hole_scores is not null then
      if not public.golf_hole_scores_ok(
        v_holes, v_gross, public.golf_parse_int_array(v_hole_scores)
      ) then
        raise exception 'VALIDATION_FAILED' using errcode = 'P0001', detail = 'hole_scores';
      end if;
    end if;

    select m.id into v_existing
    from public.matches m
    join public.golf_scores gs on gs.match_id = m.id and gs.user_id = v_user
    where m.event_id = p_event_id
      and m.sport = 'golf'
      and m.status in ('pending', 'confirmed')
    order by m.created_at desc
    limit 1;

    if v_existing is not null then
      perform public.edit_golf_scores(
        v_existing,
        jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
          'user_id', v_user,
          'gross', v_gross,
          'hole_scores', v_hole_scores
        ))),
        'bulk_scorecard_overwrite'
      );
      v_saved := array_append(v_saved, v_existing);
      v_overwritten := v_overwritten + 1;
    else
      v_id := public.submit_golf_round(jsonb_strip_nulls(jsonb_build_object(
        'club_id', v_club,
        'event_id', p_event_id,
        'played_at', v_played,
        'round_kind', v_kind,
        'course_name', v_course,
        'holes', v_holes,
        'par', v_par,
        'venue_id', v_venue,
        'front_course_id', v_front,
        'back_course_id', v_back,
        'idempotency_key', gen_random_uuid(),
        'scores', jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
          'user_id', v_user,
          'gross', v_gross,
          'hole_scores', v_hole_scores
        )))
      )));
      v_saved := array_append(v_saved, v_id);
      v_created := v_created + 1;
    end if;
  end loop;

  perform public.hook_tournament_results(p_event_id);

  return jsonb_build_object(
    'match_ids', to_jsonb(v_saved),
    'created', v_created,
    'overwritten', v_overwritten
  );
end;
$$;

comment on function public.submit_bulk_scorecard(uuid, jsonb) is
  '운영진 엑셀/홀별 일괄 저장. going 참가자만. 기존 성적 있으면 overwrite=true 필요(NEED_OVERWRITE).';

revoke all on function public.submit_bulk_scorecard(uuid, jsonb)
  from public, anon, authenticated;
grant execute on function public.submit_bulk_scorecard(uuid, jsonb) to authenticated;

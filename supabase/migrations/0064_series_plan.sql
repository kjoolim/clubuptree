-- T-020e: 연간 일정표 (FR-A33, SCR-439a, 05_API get_series_plan·update_series_plan·copy_series_next_year)
-- · get_series_plan: 회원 읽기. 시리즈 하나의 회차 전부(취소 포함)를 표로.
-- · update_series_plan: 여러 회차를 한 트랜잭션으로 '이 일정만' 수정·취소(쉬는 달). FR-A32와 같은 기록 보호,
--   응답자 알림은 한 번(묶음 키 series + 트랜잭션).
-- · copy_series_next_year: 같은 규칙·template로 다음 해 같은 기간을 만들고 next_of로 잇는다.
--   carry_month_places면 올해 '이 일정만'으로 바꾼 장소를 같은 달 새 회차에 가져온다. 쉬는 달은 가져오지 않는다.

-- ── get_series_plan ───────────────────────────────────────────
create or replace function public.get_series_plan(p_series_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  s public.event_series;
  v_next uuid;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  select * into s from public.event_series where id = p_series_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_member(s.club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  select n.id into v_next from public.event_series n where n.next_of = s.id order by n.created_at limit 1;

  return jsonb_build_object(
    'series', jsonb_build_object(
      'id', s.id,
      'club_id', s.club_id,
      'rrule', s.rrule,
      'dtstart_local', s.dtstart_local,
      'tz', s.tz,
      'until_date', s.until_date,
      'max_count', s.max_count,
      'title', s.template ->> 'title',
      'place_name', s.template ->> 'place_name',
      'season_label', s.season_label,
      'ended_at', s.ended_at,
      'next_of', s.next_of,
      'next_series_id', v_next
    ),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'event_id', e.id,
        'series_index', e.series_index,
        'starts_at', e.starts_at,
        'place_id', e.place_id,
        'place_name', e.place_name,
        'place_url', e.place_url,
        'tee_time', e.tee_time,
        'cancelled', e.cancelled_at is not null,
        'overridden', to_jsonb(e.overridden),
        'has_records', public._event_has_records(e.id)
      ) order by e.series_index)
      from public.events e
      where e.series_id = s.id
    ), '[]'::jsonb)
  );
end;
$$;

-- ── update_series_plan ────────────────────────────────────────
-- items[{event_id, starts_at?, place_id?, place_name?, place_url?, tee_time?, cancel?}]
-- 지난 일정·이미 취소된 일정은 고칠 수 없다(VALIDATION_FAILED). 기록 있는 일정은 건너뛰고 센다.
create or replace function public.update_series_plan(p_series_id uuid, p_items jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  s public.event_series;
  v_club public.clubs;
  it jsonb;
  e public.events;
  p jsonb;
  v_local timestamp;
  v_start timestamptz;
  v_tee timestamptz;
  v_place public.club_places;
  v_touched uuid[] := '{}';
  v_updated int := 0;
  v_cancelled int := 0;
  v_skipped int := 0;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 200 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  select * into s from public.event_series where id = p_series_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(s.club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  select * into v_club from public.clubs where id = s.club_id;
  if (select count(distinct x ->> 'event_id') from jsonb_array_elements(p_items) x)
     <> jsonb_array_length(p_items) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  for it in select x from jsonb_array_elements(p_items) x loop
    if jsonb_typeof(it) <> 'object' or nullif(it ->> 'event_id', '') is null
       or exists (
         select 1 from jsonb_object_keys(it) k
         where k not in ('event_id', 'starts_at', 'place_id', 'place_name', 'place_url', 'tee_time', 'cancel')
       ) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    select * into e from public.events
    where id = (it ->> 'event_id')::uuid and series_id = s.id
    for update;
    if not found then
      raise exception 'NOT_FOUND' using errcode = 'P0001';
    end if;
    if e.starts_at <= now() or e.cancelled_at is not null then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;

    if coalesce((it ->> 'cancel')::boolean, false) then
      if public._event_has_records(e.id) then
        v_skipped := v_skipped + 1;
      else
        update public.events set cancelled_at = now(), cancel_reason = null where id = e.id;
        v_cancelled := v_cancelled + 1;
        v_touched := v_touched || e.id;
      end if;
      continue;
    end if;

    -- 값 검사
    v_start := coalesce(nullif(it ->> 'starts_at', '')::timestamptz, e.starts_at);
    if (it ? 'starts_at' and (nullif(it ->> 'starts_at', '') is null or v_start <= now()))
       or (nullif(trim(it ->> 'place_url'), '') is not null and trim(it ->> 'place_url') !~* '^https?://')
       or (nullif(trim(it ->> 'place_name'), '') is not null and char_length(trim(it ->> 'place_name')) > 60)
       or (it ? 'tee_time' and v_club.sport <> 'golf') then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    if nullif(it ->> 'place_id', '') is not null then
      select * into v_place from public.club_places
      where id = (it ->> 'place_id')::uuid and club_id = s.club_id;
      if not found or v_place.archived_at is not null then
        raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
      end if;
    end if;
    v_tee := nullif(it ->> 'tee_time', '')::timestamptz;
    if v_tee is not null and abs(extract(epoch from (v_tee - v_start))) > 720 * 60 then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;

    if public._event_has_records(e.id) then
      v_skipped := v_skipped + 1;
      continue;
    end if;

    p := '{}'::jsonb;
    if it ? 'starts_at' then
      v_local := v_start at time zone public._club_timezone(s.club_id);
      p := p || jsonb_build_object('date', v_local::date, 'time', to_char(v_local, 'HH24:MI:SS'));
    end if;
    if it ? 'place_id' or it ? 'place_name' or it ? 'place_url' then
      p := p || jsonb_build_object(
        'place_id', it -> 'place_id',
        'place_name', it -> 'place_name',
        'place_url', it -> 'place_url'
      );
    end if;
    if it ? 'tee_time' then
      p := p || jsonb_build_object(
        'tee_offset_min',
        case when v_tee is null then null
             else round(extract(epoch from (v_tee - v_start)) / 60)::int end
      );
    end if;
    if public._event_apply_patch(e.id, p, true, true) then
      v_updated := v_updated + 1;
      v_touched := v_touched || e.id;
    end if;
  end loop;

  if cardinality(v_touched) > 0 then
    perform public._notify_event_responders(
      v_touched,
      s.club_id,
      'event.updated',
      jsonb_build_object('event_id', v_touched[1], 'title', s.template ->> 'title'),
      '/club/series/' || s.id::text,
      'event.updated:' || s.id::text || ':' || txid_current()::text
    );
  end if;

  return jsonb_build_object(
    'updated', v_updated,
    'cancelled', v_cancelled,
    'skipped_with_records', v_skipped
  );
end;
$$;

-- ── copy_series_next_year ─────────────────────────────────────
create or replace function public.copy_series_next_year(p_series_id uuid, p_carry_month_places boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  s public.event_series;
  v_year int;
  v_start date;
  v_dtstart timestamp;
  v_label text;
  v_new uuid;
  v_ids uuid[];
  r record;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if p_carry_month_places is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  select * into s from public.event_series where id = p_series_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(s.club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  -- '계속' 시리즈는 해가 없다
  if s.until_date is null and s.max_count is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.event_series n where n.next_of = s.id) then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;

  v_year := extract(year from s.dtstart_local)::int;
  -- 같은 기간의 첫 회가 빠지지 않게 매월은 그달 1일, 매주는 그 주 월요일부터 찾는다
  v_start := (s.dtstart_local::date + interval '1 year')::date;
  v_start := case
    when s.rrule like 'FREQ=WEEKLY%' then date_trunc('week', v_start)::date
    else date_trunc('month', v_start)::date
  end;
  v_dtstart := v_start + s.dtstart_local::time;
  v_label := case
    when s.season_label is null then null
    else replace(s.season_label, v_year::text, (v_year + 1)::text)
  end;

  insert into public.event_series (
    club_id, rrule, dtstart_local, tz, until_date, max_count, template, generated_until,
    season_label, next_of, created_by
  ) values (
    s.club_id, s.rrule, v_dtstart, s.tz,
    case when s.until_date is null then null else (s.until_date + interval '1 year')::date end,
    case when s.until_date is null then s.max_count else null end,
    s.template, v_dtstart::date, v_label, s.id, v_uid
  )
  returning id into v_new;

  v_ids := public._series_generate(v_new, null);
  if cardinality(v_ids) = 0 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  if p_carry_month_places then
    for r in
      select distinct on (extract(month from o.starts_at at time zone s.tz))
        extract(month from o.starts_at at time zone s.tz) as m,
        o.place_id, o.place_name, o.place_url
      from public.events o
      where o.series_id = s.id
        and o.cancelled_at is null
        and 'place' = any (o.overridden)
      order by extract(month from o.starts_at at time zone s.tz), o.series_index
    loop
      update public.events n
      set place_id = case
            when exists (
              select 1 from public.club_places cp
              where cp.id = r.place_id and cp.archived_at is null
            ) then r.place_id
            else null
          end,
          place_name = r.place_name,
          place_url = r.place_url,
          overridden = array['place']
      where n.series_id = v_new
        and extract(month from n.starts_at at time zone s.tz) = r.m;
    end loop;
  end if;

  perform public.enqueue_club_notification(
    s.club_id,
    'event.created',
    'push.event.created.title',
    'push.event.created.body',
    jsonb_build_object('event_id', v_ids[1], 'title', s.template ->> 'title'),
    '/club/series/' || v_new::text,
    'event.created:' || v_new::text
  );

  return jsonb_build_object('series_id', v_new, 'event_ids', to_jsonb(v_ids));
end;
$$;

revoke all on function public.get_series_plan(uuid) from public, anon, authenticated;
grant execute on function public.get_series_plan(uuid) to authenticated;
revoke all on function public.update_series_plan(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.update_series_plan(uuid, jsonb) to authenticated;
revoke all on function public.copy_series_next_year(uuid, boolean) from public, anon, authenticated;
grant execute on function public.copy_series_next_year(uuid, boolean) to authenticated;

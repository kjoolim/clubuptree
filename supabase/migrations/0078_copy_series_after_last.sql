-- 이어 만들기(copy_series_next_year): dtstart+1년이 아니라 마지막 회차 다음 회부터 (FR-A33)
-- 새 until은 그 시작 기준 1년(core oneYearUntil과 같음). 시그니처 동일 → GRANT만 다시.

create or replace function public.copy_series_next_year(p_series_id uuid, p_carry_month_places boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  s public.event_series;
  v_year_old int;
  v_year_new int;
  v_last timestamp;
  v_list timestamp[];
  v_cand timestamp;
  v_dtstart timestamp;
  v_until date;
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

  -- 마지막 회차(클럽 tz 벽시계). 취소된 회차도 시리즈 끝으로 센다
  select max(e.starts_at at time zone s.tz) into v_last
  from public.events e
  where e.series_id = s.id;
  if v_last is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  -- 원래 규칙으로 펼친 뒤, 마지막 회차보다 늦은 첫 회를 새 시작으로
  v_list := public._series_occurrences(
    s.rrule,
    s.dtstart_local,
    (v_last::date + 800),
    null,
    null,
    500
  );
  v_dtstart := null;
  foreach v_cand in array v_list loop
    if v_cand > v_last then
      v_dtstart := v_cand;
      exit;
    end if;
  end loop;
  if v_dtstart is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  -- until 있는 시리즈: 새 시작 달부터 12개월 말일(1년치, core oneYearUntil)
  if s.until_date is not null then
    v_until := (date_trunc('month', v_dtstart::date) + interval '12 months' - interval '1 day')::date;
  else
    v_until := null;
  end if;

  v_year_old := extract(year from s.dtstart_local)::int;
  v_year_new := extract(year from v_dtstart)::int;
  v_label := case
    when s.season_label is null then null
    else replace(s.season_label, v_year_old::text, v_year_new::text)
  end;

  insert into public.event_series (
    club_id, rrule, dtstart_local, tz, until_date, max_count, template, generated_until,
    season_label, next_of, created_by
  ) values (
    s.club_id, s.rrule, v_dtstart, s.tz,
    v_until,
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
    '/event/' || v_ids[1]::text,
    'event.created:' || v_new::text
  );

  return jsonb_build_object('series_id', v_new, 'event_ids', to_jsonb(v_ids));
end;
$$;

revoke all on function public.copy_series_next_year(uuid, boolean) from public, anon, authenticated;
grant execute on function public.copy_series_next_year(uuid, boolean) to authenticated;

comment on function public.copy_series_next_year(uuid, boolean) is
  'FR-A33 이어 만들기: 마지막 회차 다음 회부터 1년치(until) 또는 같은 max_count';

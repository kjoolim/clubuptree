-- T-020c: 반복 일정 규칙·시리즈 (FR-A31, SCR-403·439, 04_DATA_MODEL §3-1 event_series, 05_API create_series·preview_series·extend_series)
-- event_series: 회원 읽기(RLS), 쓰기는 RPC만. 회차는 events에 series_id·series_index로 붙는다.
-- 회차 계산 `_series_occurrences`는 packages/core/src/events/recurrence.ts와 같은 결과여야 한다
-- (recurrence.vectors.json → scripts/gen-recurrence-pgtap.mjs → tests/0062_recurrence_vectors.test.sql).
-- 수정·취소 범위(update_series·cancel_event)와 취소 열은 T-020d에서 추가한다.

create table public.event_series (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs on delete cascade,
  rrule text not null,
  dtstart_local timestamp not null,
  tz text not null,
  until_date date,
  max_count int check (max_count between 1 and 200),
  template jsonb not null,
  generated_until date not null,
  ended_at timestamptz,
  split_from uuid references public.event_series,
  season_label text check (char_length(season_label) <= 40),
  next_of uuid references public.event_series,
  created_by uuid not null references public.profiles,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on column public.event_series.rrule is
  'FREQ=WEEKLY;INTERVAL=1|2;BYDAY=.. / FREQ=MONTHLY;BYDAY=1SU..4SU|-1SU / FREQ=MONTHLY;BYMONTHDAY=1..31|-1. UNTIL·COUNT는 until_date·max_count';
comment on column public.event_series.dtstart_local is '클럽 시간대(tz) 기준 첫 회 벽시계 시각';
comment on column public.event_series.template is
  '{title, kind, duration_min, place_id, place_name, place_url, capacity, rsvp_deadline_offset_min, round_kind, course_name, tee_offset_min, facilitator_ids[]}';

create index event_series_club_idx on public.event_series (club_id, created_at desc);

create trigger event_series_set_updated_at
before update on public.event_series
for each row execute function public.set_updated_at();

alter table public.event_series enable row level security;

create policy event_series_select on public.event_series
for select to authenticated
using (public.is_club_member(club_id));

revoke all on table public.event_series from public, anon, authenticated;
grant select on table public.event_series to authenticated;

alter table public.events add column series_index int;
comment on column public.events.series_index is '시리즈 안 회차(1부터). 정렬·중복 방지';

-- 04_DATA_MODEL은 clubs.timezone을 복사한다고 적었지만 clubs에 시간대 열이 없다(0001). 지금은 모든 클럽이
-- 한국 시간이므로(0021·0002와 같은 가정) 여기 한 곳에서 정하고, 시리즈마다 tz로 복사해 둔다.
create or replace function public._club_timezone(p_club uuid)
returns text
language sql
stable
set search_path = public
as $$
  select 'Asia/Seoul'::text where p_club is not null;
$$;
revoke all on function public._club_timezone(uuid) from public, anon, authenticated;

-- 0054까지 upsert_event가 만든 매주 반복(series_id만 있고 시리즈 행이 없음)을 event_series에 이어 붙인다.
-- 그때는 12회 고정이었으므로 max_count = 기존 회차 수로 두어 extend_series가 더 만들지 않게 한다.
insert into public.event_series (
  id, club_id, rrule, dtstart_local, tz, max_count, template, generated_until, created_by, created_at
)
select
  f.series_id,
  f.club_id,
  'FREQ=WEEKLY;INTERVAL=1;BYDAY=' || coalesce(
    upper(substring(f.recurrence from 'BYDAY=([A-Za-z]{2})')),
    (array['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'])[
      extract(dow from (f.starts_at at time zone public._club_timezone(f.club_id)))::int + 1
    ]
  ),
  f.starts_at at time zone public._club_timezone(f.club_id),
  public._club_timezone(f.club_id),
  least(n.cnt, 200),
  jsonb_build_object(
    'title', f.title,
    'kind', f.kind,
    'duration_min', (extract(epoch from (f.ends_at - f.starts_at)) / 60)::int,
    'place_id', f.place_id,
    'place_name', f.place_name,
    'place_url', f.place_url,
    'capacity', f.capacity,
    'rsvp_deadline_offset_min', (extract(epoch from (f.starts_at - f.rsvp_deadline)) / 60)::int,
    'round_kind', f.round_kind,
    'course_name', f.course_name,
    'tee_offset_min', (extract(epoch from (f.tee_time - f.starts_at)) / 60)::int,
    'facilitator_ids', coalesce(
      (select jsonb_agg(ef.user_id) from public.event_facilitators ef where ef.event_id = f.id),
      '[]'::jsonb
    )
  ),
  (n.last_at at time zone public._club_timezone(f.club_id))::date,
  f.created_by,
  f.created_at
from (
  select distinct on (e.series_id) e.*
  from public.events e
  where e.series_id is not null
  order by e.series_id, e.starts_at
) f
join lateral (
  select count(*)::int as cnt, max(e2.starts_at) as last_at
  from public.events e2
  where e2.series_id = f.series_id
) n on true;

update public.events e
set series_index = r.rn
from (
  select id, row_number() over (partition by series_id order by starts_at, id)::int as rn
  from public.events
  where series_id is not null
) r
where e.id = r.id;

alter table public.events
  add constraint events_series_fk foreign key (series_id) references public.event_series on delete set null;
create unique index events_series_index_uq on public.events (series_id, series_index)
  where series_id is not null;

-- 계정 병합(0009) 대상에 event_series.created_by 추가 (TC-DB-RS-04)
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
    ('event_series', 'created_by')
$$;
revoke execute on function public.merge_member_reference_targets() from public, anon, authenticated;

-- 규칙을 펼쳐 회차 벽시계 시각 목록을 돌려준다. 지원 밖 규칙은 VALIDATION_FAILED.
-- p_until 포함, p_horizon 제외. max_count만 200 이하로 제한하고 p_limit은 이어 만들기용으로 더 클 수 있다.
create or replace function public._series_occurrences(
  p_rrule text,
  p_dtstart timestamp,
  p_until date,
  p_max int,
  p_horizon date,
  p_limit int
)
returns timestamp[]
language plpgsql
immutable
set search_path = public
as $$
declare
  v_codes text[] := array['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  v_kv jsonb := '{}'::jsonb;
  v_part text;
  v_key text;
  v_freq text;
  v_interval int;
  v_days int[];
  v_start date := p_dtstart::date;
  v_time time := p_dtstart::time;
  v_cap int;
  v_out timestamp[] := '{}';
  v_anchor date;
  v_w int := 0;
  v_d int;
  v_day date;
  v_m text[];
  v_nth int;
  v_wd int;
  v_mday int;
  v_month date;
  v_len int;
begin
  if p_rrule is null or p_dtstart is null or p_limit is null
     or (p_max is not null and (p_max < 1 or p_max > 200)) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  foreach v_part in array string_to_array(upper(trim(p_rrule)), ';') loop
    if v_part !~ '^[A-Z]+=[^=]+$' then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    v_key := split_part(v_part, '=', 1);
    if v_kv ? v_key then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    v_kv := v_kv || jsonb_build_object(v_key, split_part(v_part, '=', 2));
  end loop;
  v_freq := v_kv ->> 'FREQ';

  v_cap := least(p_limit, coalesce(p_max, p_limit));
  if v_freq = 'WEEKLY' then
    if exists (select 1 from jsonb_object_keys(v_kv) k where k not in ('FREQ', 'INTERVAL', 'BYDAY'))
       or coalesce(v_kv ->> 'INTERVAL', '1') not in ('1', '2') then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    v_interval := coalesce(v_kv ->> 'INTERVAL', '1')::int;
    select array_agg(array_position(v_codes, c) - 1 order by (array_position(v_codes, c) + 5) % 7)
    into v_days
    from unnest(string_to_array(coalesce(v_kv ->> 'BYDAY', ''), ',')) c;
    if v_days is null
       or array_position(v_days, null) is not null
       or (select count(distinct x) from unnest(v_days) x) <> cardinality(v_days) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    if v_cap < 1 then
      return v_out;
    end if;
    v_anchor := v_start - ((extract(dow from v_start)::int + 6) % 7);
    loop
      foreach v_d in array v_days loop
        v_day := v_anchor + v_w * 7 + ((v_d + 6) % 7);
        if (p_until is not null and v_day > p_until) or (p_horizon is not null and v_day >= p_horizon) then
          return v_out;
        end if;
        if v_day >= v_start then
          v_out := v_out || (v_day + v_time);
          if cardinality(v_out) >= v_cap then
            return v_out;
          end if;
        end if;
      end loop;
      v_w := v_w + v_interval;
    end loop;
  elsif v_freq = 'MONTHLY' then
    if exists (
         select 1 from jsonb_object_keys(v_kv) k
         where k not in ('FREQ', 'INTERVAL', 'BYDAY', 'BYMONTHDAY')
       )
       or coalesce(v_kv ->> 'INTERVAL', '1') <> '1'
       or (v_kv ? 'BYDAY') = (v_kv ? 'BYMONTHDAY') then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    if v_kv ? 'BYDAY' then
      v_m := regexp_match(v_kv ->> 'BYDAY', '^(-1|[1-4])(SU|MO|TU|WE|TH|FR|SA)$');
      if v_m is null then
        raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
      end if;
      v_nth := v_m[1]::int;
      v_wd := array_position(v_codes, v_m[2]) - 1;
    else
      if (v_kv ->> 'BYMONTHDAY') !~ '^(-1|[1-9]|[12][0-9]|3[01])$' then
        raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
      end if;
      v_mday := (v_kv ->> 'BYMONTHDAY')::int;
    end if;
    if v_cap < 1 then
      return v_out;
    end if;
    for i in 0..1199 loop
      v_month := (date_trunc('month', v_start) + make_interval(months => i))::date;
      v_len := extract(day from (v_month + interval '1 month' - interval '1 day'))::int;
      if v_mday is not null then
        v_day := case
          when v_mday = -1 then v_month + v_len - 1
          when v_mday <= v_len then v_month + v_mday - 1
          else null
        end;
      elsif v_nth = -1 then
        v_day := v_month + v_len - 1;
        v_day := v_day - ((extract(dow from v_day)::int - v_wd + 7) % 7);
      else
        v_day := v_month + ((v_wd - extract(dow from v_month)::int + 7) % 7) + (v_nth - 1) * 7;
      end if;
      if (p_until is not null and coalesce(v_day, v_month) > p_until)
         or (p_horizon is not null and coalesce(v_day, v_month) >= p_horizon) then
        exit;
      end if;
      if v_day is not null and v_day >= v_start then
        v_out := v_out || (v_day + v_time);
        if cardinality(v_out) >= v_cap then
          exit;
        end if;
      end if;
    end loop;
    return v_out;
  end if;
  raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
end;
$$;

-- '계속' 시리즈를 미리 만드는 범위(이 날짜 전까지): 매주 12주, 매월 12개월 (core continuousHorizon)
create or replace function public._series_continuous_horizon(p_rrule text, p_from date)
returns date
language sql
immutable
set search_path = public
as $$
  select case
    when upper(p_rrule) like 'FREQ=WEEKLY%' then p_from + 84
    else (date_trunc('month', p_from) + interval '12 months')::date
  end;
$$;

-- 시리즈의 회차를 p_horizon(제외)까지 만든다. 이미 있는 회차(series_index)는 건너뛰어 멱등이다.
create or replace function public._series_generate(p_series_id uuid, p_horizon date)
returns uuid[]
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.event_series;
  t jsonb;
  v_list timestamp[];
  v_have int;
  v_local timestamp;
  v_at timestamptz;
  v_id uuid;
  v_ids uuid[] := '{}';
  v_place public.club_places;
  v_place_name text;
  v_place_url text;
  v_dur int;
  v_offset int;
  v_tee int;
begin
  select * into s from public.event_series where id = p_series_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  t := s.template;
  v_dur := nullif(t ->> 'duration_min', '')::int;
  v_offset := nullif(t ->> 'rsvp_deadline_offset_min', '')::int;
  v_tee := nullif(t ->> 'tee_offset_min', '')::int;
  v_place_name := t ->> 'place_name';
  v_place_url := t ->> 'place_url';
  if nullif(t ->> 'place_id', '') is not null then
    -- 장소 이름이 바뀌었으면(미래 일정 적용) 새로 만드는 회차도 지금 이름을 쓴다
    select * into v_place from public.club_places where id = (t ->> 'place_id')::uuid;
    if found then
      v_place_name := v_place.name;
      v_place_url := v_place.map_url;
    end if;
  end if;

  select coalesce(max(series_index), 0) into v_have from public.events where series_id = s.id;
  v_list := public._series_occurrences(
    s.rrule, s.dtstart_local, s.until_date, s.max_count, p_horizon, v_have + 400
  );

  for i in (v_have + 1)..coalesce(cardinality(v_list), 0) loop
    v_local := v_list[i];
    v_at := v_local at time zone s.tz;
    insert into public.events (
      club_id, kind, title, starts_at, ends_at, place_id, place_name, place_url,
      capacity, rsvp_deadline, recurrence, series_id, series_index, qr_secret, created_by,
      round_kind, course_name, tee_time
    ) values (
      s.club_id,
      coalesce(t ->> 'kind', 'regular'),
      t ->> 'title',
      v_at,
      case when v_dur is null then null else v_at + make_interval(mins => v_dur) end,
      case when v_place.id is not null then v_place.id else null end,
      v_place_name,
      v_place_url,
      nullif(t ->> 'capacity', '')::int,
      case when v_offset is null then null else v_at - make_interval(mins => v_offset) end,
      s.rrule,
      s.id,
      i,
      encode(extensions.gen_random_bytes(16), 'hex'),
      s.created_by,
      t ->> 'round_kind',
      t ->> 'course_name',
      case when v_tee is null then null else v_at + make_interval(mins => v_tee) end
    )
    on conflict (series_id, series_index) where series_id is not null do nothing
    returning id into v_id;
    if v_id is not null then
      v_ids := v_ids || v_id;
      insert into public.event_facilitators (event_id, user_id)
      select v_id, f::uuid
      from jsonb_array_elements_text(coalesce(t -> 'facilitator_ids', '[]'::jsonb)) f
      where exists (
        select 1 from public.club_members m
        where m.club_id = s.club_id and m.user_id = f::uuid and m.status = 'active'
      );
    end if;
  end loop;

  update public.event_series
  set generated_until = greatest(
        generated_until,
        coalesce(p_horizon - 1, (v_list[cardinality(v_list)])::date, generated_until)
      )
  where id = s.id;
  return v_ids;
end;
$$;

-- 운영진. 규칙 검사 → 끝 조건까지(1년이면 12회) 생성, '계속'이면 매주 12주·매월 12개월 앞까지. 생성 알림 1번.
create or replace function public.create_series(p_series jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_club uuid := nullif(p_series ->> 'club_id', '')::uuid;
  v_rrule text := upper(trim(coalesce(p_series ->> 'rrule', '')));
  v_dtstart timestamp := nullif(p_series ->> 'dtstart_local', '')::timestamp;
  v_until date := nullif(p_series ->> 'until_date', '')::date;
  v_max int := nullif(p_series ->> 'max_count', '')::int;
  t jsonb := coalesce(p_series -> 'template', '{}'::jsonb);
  v_title text := nullif(trim(t ->> 'title'), '');
  v_kind text := coalesce(nullif(t ->> 'kind', ''), 'regular');
  v_dur int := nullif(t ->> 'duration_min', '')::int;
  v_capacity int := nullif(t ->> 'capacity', '')::int;
  v_offset int := nullif(t ->> 'rsvp_deadline_offset_min', '')::int;
  v_tee int := nullif(t ->> 'tee_offset_min', '')::int;
  v_place_id uuid := nullif(t ->> 'place_id', '')::uuid;
  v_place_name text := nullif(trim(t ->> 'place_name'), '');
  v_place_url text := nullif(trim(t ->> 'place_url'), '');
  v_round_kind text := nullif(t ->> 'round_kind', '');
  v_course text := nullif(trim(t ->> 'course_name'), '');
  v_facilitators uuid[] := '{}';
  v_saved public.club_places;
  v_club_row public.clubs;
  v_horizon date;
  v_series uuid;
  v_ids uuid[];
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if v_club is null or v_title is null or v_dtstart is null or v_rrule = '' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(v_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  select * into v_club_row from public.clubs where id = v_club;

  if v_kind not in ('regular', 'tournament', 'social')
     or char_length(v_title) > 80
     or (v_dur is not null and (v_dur < 1 or v_dur > 1440))
     or (v_capacity is not null and v_capacity < 1)
     or (v_offset is not null and (v_offset < 0 or v_offset > 43200))
     or (v_tee is not null and (v_tee < -720 or v_tee > 720))
     or (v_max is not null and (v_max < 1 or v_max > 200))
     or (v_until is not null and (v_until < v_dtstart::date or v_until > (v_dtstart::date + interval '2 years')::date))
     or (v_place_url is not null and v_place_url !~* '^https?://') then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  if v_place_id is not null then
    select * into v_saved from public.club_places where id = v_place_id and club_id = v_club;
    if not found or v_saved.archived_at is not null then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    v_place_name := v_saved.name;
    v_place_url := v_saved.map_url;
  end if;

  if v_club_row.sport = 'golf' then
    if (v_round_kind is not null and v_round_kind not in ('screen', 'field'))
       or (v_course is not null and char_length(v_course) > 80) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  else
    v_round_kind := null;
    v_course := null;
    v_tee := null;
  end if;

  if t ? 'facilitator_ids' then
    if jsonb_typeof(t -> 'facilitator_ids') <> 'array' then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    select coalesce(array_agg(distinct x::uuid), '{}')
    into v_facilitators
    from jsonb_array_elements_text(t -> 'facilitator_ids') as x;
    if exists (
      select 1 from unnest(v_facilitators) f(user_id)
      where not exists (
        select 1 from public.club_members m
        where m.club_id = v_club and m.user_id = f.user_id and m.status = 'active'
      )
    ) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end if;

  if v_until is null and v_max is null then
    v_horizon := public._series_continuous_horizon(
      v_rrule,
      greatest(v_dtstart::date, (now() at time zone public._club_timezone(v_club))::date)
    );
  end if;
  -- 규칙 검사(지원 밖이면 VALIDATION_FAILED)
  perform public._series_occurrences(v_rrule, v_dtstart, v_until, v_max, v_horizon, 1);

  insert into public.event_series (
    club_id, rrule, dtstart_local, tz, until_date, max_count, template, generated_until, created_by
  ) values (
    v_club, v_rrule, v_dtstart, public._club_timezone(v_club), v_until, v_max,
    jsonb_build_object(
      'title', v_title,
      'kind', v_kind,
      'duration_min', v_dur,
      'place_id', v_place_id,
      'place_name', v_place_name,
      'place_url', v_place_url,
      'capacity', v_capacity,
      'rsvp_deadline_offset_min', v_offset,
      'round_kind', v_round_kind,
      'course_name', v_course,
      'tee_offset_min', v_tee,
      'facilitator_ids', to_jsonb(v_facilitators)
    ),
    v_dtstart::date,
    v_uid
  )
  returning id into v_series;

  v_ids := public._series_generate(v_series, v_horizon);
  if cardinality(v_ids) = 0 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  perform public.enqueue_club_notification(
    v_club,
    'event.created',
    'push.event.created.title',
    'push.event.created.body',
    jsonb_build_object('event_id', v_ids[1], 'title', v_title),
    '/event/' || v_ids[1]::text,
    'event.created:' || v_series::text
  );

  return jsonb_build_object('series_id', v_series, 'event_ids', to_jsonb(v_ids));
end;
$$;

-- 회원 이상. 화면 미리보기용 (클럽 시간대 p_tz 기준 벽시계 → timestamptz)
create or replace function public.preview_series(
  p_rrule text,
  p_dtstart_local timestamp,
  p_until_date date default null,
  p_max_count int default null,
  p_n int default 3,
  p_tz text default 'Asia/Seoul'
)
returns timestamptz[]
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_out timestamptz[];
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if p_n is null or p_n < 1 or p_n > 200
     or not exists (select 1 from pg_timezone_names where name = p_tz) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  select coalesce(array_agg(x at time zone p_tz order by ord), '{}')
  into v_out
  from unnest(public._series_occurrences(p_rrule, p_dtstart_local, p_until_date, p_max_count, null, p_n))
    with ordinality as u(x, ord);
  return v_out;
end;
$$;

-- pg_cron 매일 03:10 KST: 끝 조건이 '계속'인 시리즈를 매주 12주·매월 12개월 앞까지 이어서 만든다. 멱등.
create or replace function public.extend_series()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  s record;
  v_total int := 0;
  v_ids uuid[];
begin
  for s in
    select es.id, es.rrule, es.tz, es.dtstart_local
    from public.event_series es
    where es.ended_at is null and es.until_date is null and es.max_count is null
  loop
    v_ids := public._series_generate(
      s.id,
      public._series_continuous_horizon(
        s.rrule,
        greatest(s.dtstart_local::date, (now() at time zone s.tz)::date)
      )
    );
    v_total := v_total + coalesce(cardinality(v_ids), 0);
  end loop;
  return v_total;
end;
$$;

revoke all on function public._series_occurrences(text, timestamp, date, int, date, int) from public, anon, authenticated;
revoke all on function public._series_continuous_horizon(text, date) from public, anon, authenticated;
revoke all on function public._series_generate(uuid, date) from public, anon, authenticated;
revoke all on function public.extend_series() from public, anon, authenticated;
grant execute on function public.extend_series() to service_role;
revoke all on function public.create_series(jsonb) from public, anon, authenticated;
grant execute on function public.create_series(jsonb) to authenticated;
revoke all on function public.preview_series(text, timestamp, date, int, int, text) from public, anon, authenticated;
grant execute on function public.preview_series(text, timestamp, date, int, int, text) to authenticated;

do $cron$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    begin
      perform cron.unschedule(j.jobid)
      from cron.job j
      where j.jobname = 'extend-series-daily';
    exception
      when others then
        null;
    end;
    perform cron.schedule(
      'extend-series-daily',
      '10 18 * * *',
      $job$select public.extend_series()$job$
    );
  end if;
exception
  when others then
    null;
end;
$cron$;

-- upsert_event (0060): 반복(recurrence)을 주면 create_series로 넘긴다(05_API 호환). 단일 일정 생성·수정은 그대로.
create or replace function public.upsert_event(p_event jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid := nullif(p_event->>'id', '')::uuid;
  v_club uuid := (p_event->>'club_id')::uuid;
  v_title text := nullif(trim(p_event->>'title'), '');
  v_starts timestamptz := (p_event->>'starts_at')::timestamptz;
  v_ends timestamptz := nullif(p_event->>'ends_at', '')::timestamptz;
  v_kind text := coalesce(nullif(p_event->>'kind', ''), 'regular');
  v_place_id uuid := nullif(p_event->>'place_id', '')::uuid;
  v_place text := nullif(trim(p_event->>'place_name'), '');
  v_place_url text := nullif(trim(p_event->>'place_url'), '');
  v_capacity int := nullif(p_event->>'capacity', '')::int;
  v_deadline timestamptz := nullif(p_event->>'rsvp_deadline', '')::timestamptz;
  v_recurrence text := nullif(p_event->>'recurrence', '');
  v_round_kind text := nullif(p_event->>'round_kind', '');
  v_course text := nullif(trim(p_event->>'course_name'), '');
  v_tee timestamptz := nullif(p_event->>'tee_time', '')::timestamptz;
  v_set_facilitators boolean := p_event ? 'facilitator_ids';
  v_facilitators uuid[] := '{}';
  v_sport public.sport_code;
  v_tz text;
  v_saved public.club_places;
  v_old public.events;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if v_club is null or v_title is null or v_starts is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if v_kind not in ('regular', 'tournament', 'social') then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(v_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  if v_id is not null then
    select * into v_old from public.events where id = v_id and club_id = v_club;
    if not found then
      raise exception 'NOT_FOUND' using errcode = 'P0001';
    end if;
  end if;

  if v_place_id is not null then
    select * into v_saved from public.club_places where id = v_place_id and club_id = v_club;
    if not found
       or (v_saved.archived_at is not null and v_place_id is distinct from v_old.place_id) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    v_place := v_saved.name;
    v_place_url := v_saved.map_url;
  end if;

  if (v_ends is not null and v_ends <= v_starts)
     or (v_deadline is not null and v_deadline > v_starts)
     or (v_capacity is not null and v_capacity < 1)
     or (v_place_url is not null and v_place_url !~* '^https?://') then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select c.sport into v_sport from public.clubs c where c.id = v_club;
  if v_sport = 'golf' then
    if v_round_kind is not null and v_round_kind not in ('screen', 'field') then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    if v_course is not null and char_length(v_course) > 80 then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  else
    v_round_kind := null;
    v_course := null;
    v_tee := null;
  end if;

  if v_set_facilitators then
    if jsonb_typeof(p_event->'facilitator_ids') <> 'array' then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    select coalesce(array_agg(distinct x::uuid), '{}')
    into v_facilitators
    from jsonb_array_elements_text(p_event->'facilitator_ids') as x;
    if exists (
      select 1 from unnest(v_facilitators) f(user_id)
      where not exists (
        select 1 from public.club_members m
        where m.club_id = v_club and m.user_id = f.user_id and m.status = 'active'
      )
    ) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end if;

  if v_id is not null then
    update public.events
    set title = v_title,
        starts_at = v_starts,
        ends_at = v_ends,
        kind = v_kind,
        place_id = v_place_id,
        place_name = v_place,
        place_url = v_place_url,
        overridden = case
          when (v_old.place_id is distinct from v_place_id
                or v_old.place_name is distinct from v_place
                or v_old.place_url is distinct from v_place_url)
               and not ('place' = any (v_old.overridden))
            then v_old.overridden || 'place'::text
          else v_old.overridden
        end,
        capacity = v_capacity,
        rsvp_deadline = v_deadline,
        round_kind = v_round_kind,
        course_name = v_course,
        tee_time = v_tee,
        updated_at = now()
    where id = v_id;
    if v_set_facilitators then
      delete from public.event_facilitators where event_id = v_id;
      insert into public.event_facilitators (event_id, user_id)
      select v_id, f from unnest(v_facilitators) f;
    end if;
    return v_id;
  end if;

  if v_recurrence is null then
    insert into public.events (
      club_id, kind, title, starts_at, ends_at, place_id, place_name, place_url,
      capacity, rsvp_deadline, qr_secret, created_by,
      round_kind, course_name, tee_time
    ) values (
      v_club, v_kind, v_title, v_starts, v_ends,
      v_place_id, v_place, v_place_url, v_capacity, v_deadline,
      encode(extensions.gen_random_bytes(16), 'hex'),
      v_uid,
      v_round_kind, v_course, v_tee
    )
    returning id into v_id;

    if cardinality(v_facilitators) > 0 then
      insert into public.event_facilitators (event_id, user_id)
      select v_id, f from unnest(v_facilitators) f;
    end if;

    perform public.enqueue_club_notification(
      v_club,
      'event.created',
      'push.event.created.title',
      'push.event.created.body',
      jsonb_build_object('event_id', v_id, 'title', v_title),
      '/event/' || v_id::text,
      'event.created:' || v_id::text
    );
    return v_id;
  end if;

  -- 호환: recurrence(매주)를 주면 예전처럼 12회짜리 시리즈로 만든다
  v_tz := public._club_timezone(v_club);
  return (
    public.create_series(jsonb_build_object(
      'club_id', v_club,
      'rrule', v_recurrence,
      'dtstart_local', to_char(v_starts at time zone v_tz, 'YYYY-MM-DD"T"HH24:MI:SS'),
      'max_count', 12,
      'template', jsonb_build_object(
        'title', v_title,
        'kind', v_kind,
        'duration_min', (extract(epoch from (v_ends - v_starts)) / 60)::int,
        'place_id', v_place_id,
        'place_name', v_place,
        'place_url', v_place_url,
        'capacity', v_capacity,
        'rsvp_deadline_offset_min', (extract(epoch from (v_starts - v_deadline)) / 60)::int,
        'round_kind', v_round_kind,
        'course_name', v_course,
        'tee_offset_min', (extract(epoch from (v_tee - v_starts)) / 60)::int,
        'facilitator_ids', to_jsonb(v_facilitators)
      )
    )) -> 'event_ids' ->> 0
  )::uuid;
end;
$$;

revoke all on function public.upsert_event(jsonb) from public, anon;
grant execute on function public.upsert_event(jsonb) to authenticated;

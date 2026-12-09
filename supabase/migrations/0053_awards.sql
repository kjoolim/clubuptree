-- T-047: 시상·중복 수상 방지 (FR-H01~H04)

create table public.award_types (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs on delete cascade,
  name text not null,
  sport public.sport_code,
  method text not null check (method in ('rank', 'stat', 'manual')),
  criteria jsonb not null default '{}',
  prize text,
  prize_amount bigint,
  currency char(3) not null default 'KRW',
  priority int not null default 100,
  group_key text,
  dedupe jsonb not null default '{}',
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index award_types_club_priority_idx on public.award_types (club_id, priority, created_at);

create table public.award_grants (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs on delete cascade,
  award_type_id uuid not null references public.award_types on delete cascade,
  event_id uuid references public.events on delete set null,
  user_id uuid not null references public.profiles,
  status text not null default 'granted' check (status in ('granted', 'revoked')),
  basis jsonb not null default '{}',
  granted_at timestamptz not null default now(),
  granted_by uuid not null references public.profiles,
  override_reason text
);
create index award_grants_history_idx on public.award_grants (club_id, user_id, award_type_id, granted_at desc)
  where status = 'granted';
create unique index one_grant_per_event_award on public.award_grants (event_id, award_type_id, user_id)
  where status = 'granted' and event_id is not null;

alter table public.sponsorships
  add constraint sponsorships_award_type_fk
  foreign key (award_type_id) references public.award_types (id) on delete set null;

alter table public.award_types enable row level security;
alter table public.award_grants enable row level security;

create policy award_types_select on public.award_types
  for select using (public.is_club_member(club_id));

create policy award_grants_select on public.award_grants
  for select using (public.is_club_member(club_id));

revoke all on table public.award_types from public, anon, authenticated;
revoke all on table public.award_grants from public, anon, authenticated;
grant select on table public.award_types to authenticated;
grant select on table public.award_grants to authenticated;

-- ── 순수 배정 (packages/core/awards/assign.ts와 동일 규칙) ──

create or replace function public._award_month_diff(p_from timestamptz, p_to timestamptz)
returns int
language sql
immutable
as $$
  select (extract(year from age(p_to, p_from))::int * 12)
       + extract(month from age(p_to, p_from))::int;
$$;

create or replace function public._award_year_grant_count(
  p_user_id text,
  p_event_date timestamptz,
  p_history jsonb,
  p_in_event int
)
returns int
language plpgsql
immutable
as $$
declare
  v_year int := extract(year from p_event_date)::int;
  v_h jsonb;
  v_n int := coalesce(p_in_event, 0);
begin
  for v_h in select * from jsonb_array_elements(coalesce(p_history, '[]'::jsonb)) loop
    if v_h->>'user_id' = p_user_id
       and extract(year from (v_h->>'granted_at')::timestamptz)::int = v_year then
      v_n := v_n + 1;
    end if;
  end loop;
  return v_n;
end;
$$;

create or replace function public._award_cooling_down(
  p_award_type_id text,
  p_user_id text,
  p_event_date timestamptz,
  p_history jsonb,
  p_cooldown jsonb
)
returns boolean
language plpgsql
immutable
as $$
declare
  v_h jsonb;
  v_granted timestamptz;
  v_unit text := coalesce(p_cooldown->>'unit', 'months');
  v_value int := coalesce((p_cooldown->>'value')::int, 1);
begin
  for v_h in select * from jsonb_array_elements(coalesce(p_history, '[]'::jsonb)) loop
    if v_h->>'user_id' = p_user_id and v_h->>'award_type_id' = p_award_type_id then
      v_granted := (v_h->>'granted_at')::timestamptz;
      if v_unit = 'months' and public._award_month_diff(v_granted, p_event_date) < v_value then
        return true;
      elsif v_unit = 'days' and p_event_date - v_granted < make_interval(days => v_value) then
        return true;
      elsif v_unit in ('year', 'season')
        and extract(year from v_granted)::int = extract(year from p_event_date)::int then
        return true;
      end if;
    end if;
  end loop;
  return false;
end;
$$;

create or replace function public._award_check_dedupe(
  p_user_id text,
  p_award jsonb,
  p_event_date timestamptz,
  p_history jsonb,
  p_state jsonb
)
returns text
language plpgsql
immutable
as $$
declare
  v_dedupe jsonb := coalesce(p_award->'dedupe', '{}'::jsonb);
  v_max_ev int := nullif(v_dedupe->>'max_per_event', '')::int;
  v_max_yr int := nullif(v_dedupe->>'max_per_year', '')::int;
  v_group text := p_award->>'group_key';
  v_cnt int;
  v_groups jsonb;
begin
  if v_max_ev is not null and v_max_ev > 0 then
    v_cnt := coalesce((p_state->'counts'->>p_user_id)::int, 0);
    if v_cnt >= v_max_ev then return 'max_per_event'; end if;
  end if;
  if coalesce((v_dedupe->>'group_once_per_event')::boolean, false) and v_group is not null then
    v_groups := coalesce(p_state->'groups'->p_user_id, '[]'::jsonb);
    if v_groups @> to_jsonb(v_group) then return 'group_once_per_event'; end if;
  end if;
  if v_dedupe ? 'same_award_cooldown'
     and public._award_cooling_down(p_award->>'id', p_user_id, p_event_date, p_history, v_dedupe->'same_award_cooldown') then
    return 'same_award_cooldown';
  end if;
  if v_max_yr is not null and v_max_yr > 0 then
    v_cnt := coalesce((p_state->'counts'->>p_user_id)::int, 0);
    if public._award_year_grant_count(p_user_id, p_event_date, p_history, v_cnt) >= v_max_yr then
      return 'max_per_year';
    end if;
  end if;
  return null;
end;
$$;

create or replace function public._award_record_state(p_state jsonb, p_user_id text, p_group text)
returns jsonb
language plpgsql
immutable
as $$
declare
  v_state jsonb := coalesce(p_state, '{"counts":{},"groups":{}}'::jsonb);
  v_cnt int := coalesce((v_state->'counts'->>p_user_id)::int, 0) + 1;
  v_groups jsonb;
begin
  v_state := jsonb_set(v_state, array['counts', p_user_id], to_jsonb(v_cnt), true);
  if p_group is not null and p_group <> '' then
    v_groups := coalesce(v_state->'groups'->p_user_id, '[]'::jsonb);
    if not (v_groups @> to_jsonb(p_group)) then
      v_groups := v_groups || to_jsonb(p_group);
    end if;
    v_state := jsonb_set(v_state, array['groups', p_user_id], v_groups, true);
  end if;
  return v_state;
end;
$$;

create or replace function public._awards_assign(p_input jsonb)
returns jsonb
language plpgsql
immutable
as $$
declare
  v_event_date timestamptz := (p_input->>'event_date')::timestamptz;
  v_types jsonb := coalesce(p_input->'award_types', '[]'::jsonb);
  v_gross jsonb := coalesce(p_input->'gross_standings', '[]'::jsonb);
  v_net jsonb := coalesce(p_input->'net_standings', '[]'::jsonb);
  v_stats jsonb := coalesce(p_input->'stats', '{}'::jsonb);
  v_history jsonb := coalesce(p_input->'history', '[]'::jsonb);
  v_manual jsonb := coalesce(p_input->'manual', '[]'::jsonb);
  v_state jsonb := '{"counts":{},"groups":{}}'::jsonb;
  v_out jsonb := '[]'::jsonb;
  v_award jsonb;
  v_metric text;
  v_target_rank int;
  v_standings jsonb;
  v_candidate text;
  v_user_id text;
  v_skipped jsonb;
  v_warnings jsonb;
  v_basis jsonb;
  v_reason text;
  v_pick text;
  v_passed text;
  v_cand jsonb;
  v_rank int;
  v_stat_key text;
  v_stat_rows jsonb;
begin
  for v_award in
    select e.value
    from jsonb_array_elements(v_types) e(value)
    order by (e.value->>'priority')::int, e.value->>'id'
  loop
    if coalesce((v_award->>'active')::boolean, true) is false then
      continue;
    end if;

    v_skipped := '[]'::jsonb;
    v_warnings := '[]'::jsonb;
    v_user_id := null;
    v_basis := '{}'::jsonb;

    if v_award->>'method' = 'manual' then
      select m->>'user_id' into v_pick
      from jsonb_array_elements(v_manual) m
      where m->>'award_type_id' = v_award->>'id'
      limit 1;
      if v_pick is null then
        v_out := v_out || jsonb_build_array(jsonb_build_object(
          'award_type_id', v_award->>'id',
          'user_id', null,
          'basis', jsonb_build_object('method', 'manual'),
          'skipped', v_skipped,
          'warnings', v_warnings
        ));
        continue;
      end if;
      v_reason := public._award_check_dedupe(v_pick, v_award, v_event_date, v_history, v_state);
      if v_reason is not null then
        v_warnings := v_warnings || jsonb_build_array(format('dedupe_%s', v_reason));
        v_skipped := v_skipped || jsonb_build_array(jsonb_build_object('user_id', v_pick, 'reason', v_reason));
      end if;
      v_user_id := v_pick;
      v_basis := jsonb_build_object('method', 'manual', 'designated_user_id', v_pick);
      v_state := public._award_record_state(v_state, v_user_id, v_award->>'group_key');
      v_out := v_out || jsonb_build_array(jsonb_build_object(
        'award_type_id', v_award->>'id',
        'user_id', v_user_id,
        'basis', v_basis,
        'skipped', v_skipped,
        'warnings', v_warnings
      ));
      continue;
    end if;

    if v_award->>'method' = 'rank' then
      v_metric := coalesce(v_award->'criteria'->>'metric', 'net');
      v_target_rank := coalesce((v_award->'criteria'->>'rank')::int, 1);
      v_standings := case when v_metric = 'gross' then v_gross else v_net end;
      v_passed := null;
      for v_rank in
        select distinct (s->>'rank')::int
        from jsonb_array_elements(v_standings) s
        where (s->>'rank')::int >= v_target_rank
        order by 1
      loop
        for v_cand in select s from jsonb_array_elements(v_standings) s where (s->>'rank')::int = v_rank loop
          v_candidate := v_cand->>'user_id';
          v_reason := public._award_check_dedupe(v_candidate, v_award, v_event_date, v_history, v_state);
          if v_reason is not null then
            if v_passed is null then v_passed := v_candidate; end if;
            v_skipped := v_skipped || jsonb_build_array(jsonb_build_object(
              'user_id', v_candidate,
              'reason', v_reason,
              'detail', case when v_reason = 'same_award_cooldown' then 'recent_grant' end
            ));
            continue;
          end if;
          v_user_id := v_candidate;
          exit;
        end loop;
        exit when v_user_id is not null;
      end loop;
      if v_user_id is not null then
        v_basis := jsonb_build_object(
          'method', 'rank',
          'metric', v_metric,
          'rank', v_target_rank,
          'passed_from', v_passed,
          'skip_reasons', v_skipped
        );
        v_state := public._award_record_state(v_state, v_user_id, v_award->>'group_key');
      else
        v_basis := jsonb_build_object('method', 'rank', 'empty', true, 'skip_reasons', v_skipped);
      end if;
    else
      v_stat_key := v_award->'criteria'->>'stat';
      v_stat_rows := coalesce(v_stats->v_stat_key, '[]'::jsonb);
      v_passed := null;
      for v_cand in
        select s
        from jsonb_array_elements(v_stat_rows) s
        order by
          case when coalesce(v_award->'criteria'->>'order', 'desc') = 'desc'
            then -(s->>'value')::numeric else (s->>'value')::numeric end,
          s->>'user_id'
      loop
        v_candidate := v_cand->>'user_id';
        v_reason := public._award_check_dedupe(v_candidate, v_award, v_event_date, v_history, v_state);
        if v_reason is not null then
          if v_passed is null then v_passed := v_candidate; end if;
          v_skipped := v_skipped || jsonb_build_array(jsonb_build_object('user_id', v_candidate, 'reason', v_reason));
          continue;
        end if;
        v_user_id := v_candidate;
        exit;
      end loop;
      if v_user_id is not null then
        v_basis := jsonb_build_object('method', 'stat', 'stat', v_stat_key, 'passed_from', v_passed, 'skip_reasons', v_skipped);
        v_state := public._award_record_state(v_state, v_user_id, v_award->>'group_key');
      else
        v_basis := jsonb_build_object('method', 'stat', 'empty', true, 'skip_reasons', v_skipped);
      end if;
    end if;

    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'award_type_id', v_award->>'id',
      'user_id', v_user_id,
      'basis', v_basis,
      'skipped', v_skipped,
      'warnings', v_warnings
    ));
  end loop;
  return v_out;
end;
$$;

create or replace function public.upsert_award_type(p_award_type jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_club uuid := nullif(p_award_type->>'club_id', '')::uuid;
  v_id uuid := nullif(p_award_type->>'id', '')::uuid;
  v_name text := nullif(trim(coalesce(p_award_type->>'name', '')), '');
  v_method text := nullif(p_award_type->>'method', '');
begin
  if v_uid is null then raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001'; end if;
  if v_club is null or v_name is null or v_method is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if v_method not in ('rank', 'stat', 'manual') then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(v_club) then raise exception 'FORBIDDEN' using errcode = 'P0001'; end if;

  if v_id is null then
    insert into public.award_types (
      club_id, name, sport, method, criteria, prize, prize_amount, currency,
      priority, group_key, dedupe, active
    ) values (
      v_club,
      v_name,
      nullif(p_award_type->>'sport', '')::public.sport_code,
      v_method,
      coalesce(p_award_type->'criteria', '{}'::jsonb),
      nullif(p_award_type->>'prize', ''),
      nullif(p_award_type->>'prize_amount', '')::bigint,
      coalesce(nullif(p_award_type->>'currency', ''), 'KRW'),
      coalesce((p_award_type->>'priority')::int, 100),
      nullif(p_award_type->>'group_key', ''),
      coalesce(p_award_type->'dedupe', '{}'::jsonb),
      coalesce((p_award_type->>'active')::boolean, true)
    ) returning id into v_id;
  else
    update public.award_types set
      name = v_name,
      sport = coalesce(nullif(p_award_type->>'sport', '')::public.sport_code, sport),
      method = v_method,
      criteria = coalesce(p_award_type->'criteria', criteria),
      prize = case when p_award_type ? 'prize' then nullif(p_award_type->>'prize', '') else prize end,
      prize_amount = case when p_award_type ? 'prize_amount' then nullif(p_award_type->>'prize_amount', '')::bigint else prize_amount end,
      currency = coalesce(nullif(p_award_type->>'currency', ''), currency),
      priority = coalesce((p_award_type->>'priority')::int, priority),
      group_key = case when p_award_type ? 'group_key' then nullif(p_award_type->>'group_key', '') else group_key end,
      dedupe = coalesce(p_award_type->'dedupe', dedupe),
      active = case when p_award_type ? 'active' then coalesce((p_award_type->>'active')::boolean, true) else active end
    where id = v_id and club_id = v_club;
    if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  end if;
  return v_id;
end;
$$;

create or replace function public.preview_awards(
  p_event_id uuid,
  p_manual jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_event public.events%rowtype;
  v_types jsonb;
  v_gross jsonb;
  v_net jsonb;
  v_history jsonb;
  v_row jsonb;
begin
  if v_uid is null then raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001'; end if;
  select * into v_event from public.events where id = p_event_id;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if not public.is_club_admin(v_event.club_id) then raise exception 'FORBIDDEN' using errcode = 'P0001'; end if;

  select coalesce(jsonb_agg(to_jsonb(t) order by t.priority, t.id), '[]'::jsonb)
  into v_types
  from public.award_types t
  where t.club_id = v_event.club_id and t.active;

  v_gross := coalesce((
    select jsonb_agg(jsonb_build_object('user_id', s->>'user_id', 'rank', (s->>'rank')::int) order by (s->>'rank')::int)
    from jsonb_array_elements(public.get_tournament_standings(p_event_id, 'gross')) s
  ), '[]'::jsonb);
  v_net := coalesce((
    select jsonb_agg(jsonb_build_object('user_id', s->>'user_id', 'rank', (s->>'rank')::int) order by (s->>'rank')::int)
    from jsonb_array_elements(public.get_tournament_standings(p_event_id, 'net')) s
  ), '[]'::jsonb);

  select coalesce(jsonb_agg(jsonb_build_object(
    'user_id', g.user_id::text,
    'award_type_id', g.award_type_id::text,
    'granted_at', g.granted_at
  ) order by g.granted_at desc), '[]'::jsonb)
  into v_history
  from public.award_grants g
  where g.club_id = v_event.club_id and g.status = 'granted';

  return public._awards_assign(jsonb_build_object(
    'event_date', coalesce(v_event.starts_at, now()),
    'award_types', v_types,
    'gross_standings', v_gross,
    'net_standings', v_net,
    'stats', '{}'::jsonb,
    'history', v_history,
    'manual', coalesce(p_manual, '[]'::jsonb)
  ));
end;
$$;

create or replace function public.confirm_awards(
  p_event_id uuid,
  p_grants jsonb,
  p_overrides jsonb default '[]'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_event public.events%rowtype;
  v_g jsonb;
  v_type public.award_types%rowtype;
  v_type_id uuid;
  v_user_id uuid;
  v_reason text;
  v_basis jsonb;
  v_types jsonb;
  v_gross jsonb;
  v_net jsonb;
  v_history jsonb;
  v_manual jsonb := '[]'::jsonb;
  v_auto jsonb;
  v_auto_row jsonb;
  v_auto_user uuid;
begin
  if v_uid is null then raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001'; end if;
  select * into v_event from public.events where id = p_event_id;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if not public.is_club_admin(v_event.club_id) then raise exception 'FORBIDDEN' using errcode = 'P0001'; end if;

  -- 수동 항목은 클라이언트 지정을 assign 입력으로 사용 (자동 배정 비교 대상)
  for v_g in select * from jsonb_array_elements(coalesce(p_grants, '[]'::jsonb)) loop
    v_type_id := nullif(v_g->>'award_type_id', '')::uuid;
    v_user_id := nullif(v_g->>'user_id', '')::uuid;
    if v_type_id is null or v_user_id is null then
      continue;
    end if;
    select * into v_type from public.award_types where id = v_type_id;
    if found and v_type.method = 'manual' then
      v_manual := v_manual || jsonb_build_array(jsonb_build_object(
        'award_type_id', v_type_id::text,
        'user_id', v_user_id::text
      ));
    end if;
  end loop;

  select coalesce(jsonb_agg(to_jsonb(t) order by t.priority, t.id), '[]'::jsonb)
  into v_types
  from public.award_types t
  where t.club_id = v_event.club_id and t.active;

  v_gross := coalesce((
    select jsonb_agg(jsonb_build_object('user_id', s->>'user_id', 'rank', (s->>'rank')::int) order by (s->>'rank')::int)
    from jsonb_array_elements(public.get_tournament_standings(p_event_id, 'gross')) s
  ), '[]'::jsonb);
  v_net := coalesce((
    select jsonb_agg(jsonb_build_object('user_id', s->>'user_id', 'rank', (s->>'rank')::int) order by (s->>'rank')::int)
    from jsonb_array_elements(public.get_tournament_standings(p_event_id, 'net')) s
  ), '[]'::jsonb);

  select coalesce(jsonb_agg(jsonb_build_object(
    'user_id', g.user_id::text,
    'award_type_id', g.award_type_id::text,
    'granted_at', g.granted_at
  ) order by g.granted_at desc), '[]'::jsonb)
  into v_history
  from public.award_grants g
  where g.club_id = v_event.club_id and g.status = 'granted';

  v_auto := public._awards_assign(jsonb_build_object(
    'event_date', coalesce(v_event.starts_at, now()),
    'award_types', v_types,
    'gross_standings', v_gross,
    'net_standings', v_net,
    'stats', '{}'::jsonb,
    'history', v_history,
    'manual', v_manual
  ));

  for v_g in select * from jsonb_array_elements(coalesce(p_grants, '[]'::jsonb)) loop
    v_type_id := nullif(v_g->>'award_type_id', '')::uuid;
    v_user_id := nullif(v_g->>'user_id', '')::uuid;
    if v_type_id is null or v_user_id is null then
      continue;
    end if;

    select * into v_type from public.award_types where id = v_type_id;
    if not found or v_type.club_id <> v_event.club_id then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;

    if not exists (
      select 1 from public.club_members cm
      where cm.club_id = v_event.club_id
        and cm.user_id = v_user_id
        and cm.status = 'active'
    ) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;

    select a into v_auto_row
    from jsonb_array_elements(coalesce(v_auto, '[]'::jsonb)) a
    where a->>'award_type_id' = v_type_id::text
    limit 1;

    v_auto_user := nullif(v_auto_row->>'user_id', '')::uuid;
    v_reason := null;
    select nullif(trim(coalesce(o->>'reason', '')), '') into v_reason
    from jsonb_array_elements(coalesce(p_overrides, '[]'::jsonb)) o
    where (o->>'award_type_id')::uuid = v_type_id
      and (nullif(o->>'user_id', '')::uuid is null or nullif(o->>'user_id', '')::uuid = v_user_id)
    limit 1;
    if v_g ? 'override_reason' then
      v_reason := coalesce(nullif(trim(coalesce(v_g->>'override_reason', '')), ''), v_reason);
    end if;

    if v_auto_user is distinct from v_user_id then
      if v_reason is null then
        raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
      end if;
      v_basis := jsonb_build_object(
        'method', 'override',
        'requested_user_id', v_user_id,
        'auto_user_id', v_auto_user,
        'auto_basis', coalesce(v_auto_row->'basis', '{}'::jsonb)
      );
    else
      v_basis := coalesce(v_auto_row->'basis', '{}'::jsonb);
      v_reason := null;
    end if;

    insert into public.award_grants (
      club_id, award_type_id, event_id, user_id, basis, granted_by, override_reason
    ) values (
      v_event.club_id, v_type_id, p_event_id, v_user_id, v_basis, v_uid, v_reason
    )
    on conflict do nothing;
  end loop;
  -- feed_items · 명예의 전당: T-050 이후
end;
$$;

create or replace function public.get_award_history(
  p_club_id uuid,
  p_user_id uuid default null,
  p_award_type_id uuid default null,
  p_from timestamptz default null,
  p_to timestamptz default null
)
returns jsonb
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_admin boolean;
begin
  if v_uid is null then raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001'; end if;
  if not public.is_club_member(p_club_id) then raise exception 'FORBIDDEN' using errcode = 'P0001'; end if;
  v_admin := public.is_club_admin(p_club_id);

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', g.id,
      'award_type_id', g.award_type_id,
      'award_name', at.name,
      'event_id', g.event_id,
      'user_id', g.user_id,
      'user_name', coalesce(nullif(cm.display_name, ''), p.nickname, '—'),
      'granted_at', g.granted_at,
      'basis', g.basis,
      'override_reason', g.override_reason,
      'next_eligible_at', case when v_admin then public._award_next_eligible(at, g.user_id, g.granted_at) end
    ) order by g.granted_at desc)
    from public.award_grants g
    join public.award_types at on at.id = g.award_type_id
    join public.profiles p on p.id = g.user_id
    left join public.club_members cm on cm.club_id = g.club_id and cm.user_id = g.user_id
    where g.club_id = p_club_id
      and g.status = 'granted'
      and (p_user_id is null or g.user_id = p_user_id)
      and (p_award_type_id is null or g.award_type_id = p_award_type_id)
      and (p_from is null or g.granted_at >= p_from)
      and (p_to is null or g.granted_at <= p_to)
  ), '[]'::jsonb);
end;
$$;

create or replace function public._award_next_eligible(
  p_type public.award_types,
  p_user_id uuid,
  p_last_grant timestamptz
)
returns timestamptz
language plpgsql
stable
as $$
declare
  v_cd jsonb := p_type.dedupe->'same_award_cooldown';
  v_unit text;
  v_value int;
begin
  if v_cd is null then return null; end if;
  v_unit := coalesce(v_cd->>'unit', 'months');
  v_value := coalesce((v_cd->>'value')::int, 1);
  if v_unit = 'months' then return p_last_grant + make_interval(months => v_value); end if;
  if v_unit = 'days' then return p_last_grant + make_interval(days => v_value); end if;
  if v_unit in ('year', 'season') then
    return make_timestamptz(extract(year from p_last_grant)::int + 1, 1, 1, 0, 0, 0, 'UTC');
  end if;
  return null;
end;
$$;

revoke all on function public._award_month_diff(timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public._award_year_grant_count(text, timestamptz, jsonb, int) from public, anon, authenticated;
revoke all on function public._award_cooling_down(text, text, timestamptz, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public._award_check_dedupe(text, jsonb, timestamptz, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public._award_record_state(jsonb, text, text) from public, anon, authenticated;
revoke all on function public._awards_assign(jsonb) from public, anon, authenticated;
revoke all on function public._award_next_eligible(public.award_types, uuid, timestamptz) from public, anon, authenticated;

revoke all on function public.upsert_award_type(jsonb) from public, anon, authenticated;
revoke all on function public.preview_awards(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.confirm_awards(uuid, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.get_award_history(uuid, uuid, uuid, timestamptz, timestamptz) from public, anon, authenticated;

grant execute on function public.upsert_award_type(jsonb) to authenticated;
grant execute on function public.preview_awards(uuid, jsonb) to authenticated;
grant execute on function public.confirm_awards(uuid, jsonb, jsonb) to authenticated;
grant execute on function public.get_award_history(uuid, uuid, uuid, timestamptz, timestamptz) to authenticated;

-- merge_member_reference_targets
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
    ('award_grants', 'granted_by')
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
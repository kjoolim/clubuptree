-- T-046: 조건별 핸디 정책 (FR-B16)

create table public.handicap_policies (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs on delete cascade,
  name text not null,
  base text not null check (base in ('club_screen','club_field','fixed','recent_avg')),
  recent_n int check (recent_n between 1 and 20),
  rules jsonb not null default '[]',
  combine text not null default 'sum' check (combine in ('sum','best_one')),
  min_value numeric not null default 0,
  max_value numeric not null default 36,
  rounding text not null default 'round' check (rounding in ('round','floor','ceil','one_decimal')),
  age_basis text not null default 'year_end' check (age_basis in ('year_end','event_date')),
  is_default boolean not null default false,
  updated_by uuid references public.profiles,
  updated_at timestamptz not null default now()
);
create unique index one_default_handicap_policy on public.handicap_policies (club_id) where is_default;
create index handicap_policies_club_idx on public.handicap_policies (club_id, updated_at desc);

alter table public.events
  add constraint events_handicap_policy_fk
  foreign key (handicap_policy_id) references public.handicap_policies (id);

create table public.member_fixed_handicaps (
  club_id uuid not null references public.clubs on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  value numeric not null,
  set_by uuid references public.profiles,
  set_at timestamptz not null default now(),
  primary key (club_id, user_id)
);

create table public.handicap_snapshots (
  event_id uuid not null references public.events on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  policy_id uuid not null references public.handicap_policies,
  base_value numeric,
  applied jsonb not null default '[]',
  final_value numeric not null,
  overridden_by uuid references public.profiles,
  override_reason text,
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

alter table public.handicap_policies enable row level security;
alter table public.member_fixed_handicaps enable row level security;
alter table public.handicap_snapshots enable row level security;

-- P13: 회원 읽기, 쓰기는 RPC
create policy handicap_policies_select on public.handicap_policies
  for select using (public.is_club_member(club_id));
create policy member_fixed_handicaps_select on public.member_fixed_handicaps
  for select using (public.is_club_member(club_id));
-- 회원은 본인 행만, 운영진은 클럽 전체 (applied·base·override 민감 필드 보호).
-- 순위표는 get_tournament_standings(security definer)가 final_value만 반환.
create policy handicap_snapshots_select on public.handicap_snapshots
  for select using (
    user_id = auth.uid()
    or exists (
      select 1 from public.events e
      where e.id = event_id and public.is_club_admin(e.club_id)
    )
  );

revoke all on table public.handicap_policies from public, anon, authenticated;
revoke all on table public.member_fixed_handicaps from public, anon, authenticated;
revoke all on table public.handicap_snapshots from public, anon, authenticated;
grant select on table public.handicap_policies to authenticated;
grant select on table public.member_fixed_handicaps to authenticated;
grant select on table public.handicap_snapshots to authenticated;

-- ── 순수 계산 (packages/core/handicap/policy.ts와 동일 규칙) ──

create or replace function public._handicap_member_age(
  p_birth_year smallint,
  p_age_basis text,
  p_ref timestamptz
)
returns int
language sql
immutable
as $$
  select case
    when p_birth_year is null then null
    else (
      extract(year from case when p_age_basis = 'year_end'
        then make_timestamptz(extract(year from p_ref)::int, 12, 31, 23, 59, 59, 'UTC')
        else p_ref end
      )::int - p_birth_year
    )
  end;
$$;

create or replace function public._handicap_round_value(p_value numeric, p_rounding text)
returns numeric
language sql
immutable
as $$
  select case p_rounding
    when 'floor' then floor(p_value)
    when 'ceil' then ceil(p_value)
    when 'one_decimal' then round(p_value, 1)
    else round(p_value)
  end;
$$;


create or replace function public._handicap_compute_pure(
  p_policy jsonb,
  p_member jsonb,
  p_ref timestamptz
)
returns jsonb
language plpgsql
immutable
set search_path = public
as $$
declare
  v_base numeric := 0;
  v_work numeric;
  v_rule jsonb;
  v_when jsonb;
  v_adj jsonb;
  v_age int;
  v_matched jsonb := '[]'::jsonb;
  v_applied jsonb := '[]'::jsonb;
  v_add_total numeric := 0;
  v_best_add numeric := null;
  v_best_rule jsonb := null;
  v_warnings text[] := '{}';
  v_set numeric := null;
  v_raw numeric;
  v_final numeric;
  v_orig_base numeric;
  v_gender text := nullif(p_member->>'gender', '');
  v_tags text[] := coalesce(
    (select array_agg(x) from jsonb_array_elements_text(coalesce(p_member->'tags', '[]'::jsonb)) t(x)),
    '{}'
  );
  v_birth smallint := nullif(p_member->>'birth_year', '')::smallint;
  v_combine text := coalesce(p_policy->>'combine', 'best_one');
  v_rounding text := coalesce(p_policy->>'rounding', 'round');
  v_age_basis text := coalesce(p_policy->>'age_basis', 'year_end');
  v_min numeric := coalesce((p_policy->>'min_value')::numeric, 0);
  v_max numeric := coalesce((p_policy->>'max_value')::numeric, 36);
  v_base_kind text := coalesce(p_policy->>'base', 'club_screen');
begin
  case v_base_kind
    when 'club_field' then v_base := coalesce((p_member->>'club_handicap_field')::numeric, 0);
    when 'fixed' then v_base := coalesce((p_member->>'fixed_handicap')::numeric, 0);
    when 'recent_avg' then v_base := coalesce((p_member->>'recent_avg_handicap')::numeric, 0);
    else v_base := coalesce((p_member->>'club_handicap_screen')::numeric, 0);
  end case;
  v_orig_base := v_base;

  for v_rule in select * from jsonb_array_elements(coalesce(p_policy->'rules', '[]'::jsonb)) loop
    v_when := v_rule->'when';
    if v_when ? 'age_gte' or v_when ? 'age_lt' then
      v_age := (
        select case
          when v_birth is null then null
          else (
            extract(year from case when v_age_basis = 'year_end'
              then make_timestamptz(extract(year from p_ref)::int, 12, 31, 23, 59, 59, 'UTC')
              else p_ref end)::int - v_birth
            - case
              when extract(month from case when v_age_basis = 'year_end'
                    then make_timestamptz(extract(year from p_ref)::int, 12, 31, 23, 59, 59, 'UTC')
                    else p_ref end) * 100
                   + extract(day from case when v_age_basis = 'year_end'
                    then make_timestamptz(extract(year from p_ref)::int, 12, 31, 23, 59, 59, 'UTC')
                    else p_ref end)
                 < coalesce(nullif(p_member->>'birth_month','')::int, 1) * 100
                   + coalesce(nullif(p_member->>'birth_day','')::int, 1)
              then 1 else 0 end
          )
        end
      );
      if v_age is null then
        if not ('나이 정보 없음' = any (v_warnings)) then
          v_warnings := array_append(v_warnings, '나이 정보 없음');
        end if;
        continue;
      end if;
      if v_when ? 'age_gte' and v_age < (v_when->>'age_gte')::int then continue; end if;
      if v_when ? 'age_lt' and v_age >= (v_when->>'age_lt')::int then continue; end if;
    end if;
    if v_when ? 'gender' and v_gender is distinct from (v_when->>'gender') then continue; end if;
    if v_when ? 'tag' and not ((v_when->>'tag') = any (v_tags)) then continue; end if;
    v_matched := v_matched || jsonb_build_array(v_rule);
  end loop;

  for v_rule in select * from jsonb_array_elements(v_matched) loop
    v_adj := v_rule->'adjust';
    if v_adj->>'op' = 'set' and v_set is null then
      v_set := (v_adj->>'value')::numeric;
    end if;
  end loop;

  v_work := coalesce(v_set, v_base);

  if v_set is not null then
    v_applied := v_applied || jsonb_build_array(jsonb_build_object(
      'rule_id', (select r->>'id' from jsonb_array_elements(v_matched) r where r->'adjust'->>'op' = 'set' limit 1),
      'label', (select r->>'label' from jsonb_array_elements(v_matched) r where r->'adjust'->>'op' = 'set' limit 1),
      'delta', v_set - v_orig_base
    ));
  end if;

  for v_rule in select * from jsonb_array_elements(v_matched) loop
    v_adj := v_rule->'adjust';
    if v_adj->>'op' <> 'add' then continue; end if;
    if v_combine = 'best_one' then
      if v_best_add is null or (v_adj->>'value')::numeric > v_best_add then
        v_best_add := (v_adj->>'value')::numeric;
        v_best_rule := v_rule;
      end if;
    else
      v_add_total := v_add_total + (v_adj->>'value')::numeric;
      v_applied := v_applied || jsonb_build_array(jsonb_build_object(
        'rule_id', v_rule->>'id',
        'label', v_rule->>'label',
        'delta', (v_adj->>'value')::numeric
      ));
    end if;
  end loop;

  if v_combine = 'best_one' and v_best_rule is not null then
    v_add_total := v_best_add;
    v_applied := v_applied || jsonb_build_array(jsonb_build_object(
      'rule_id', v_best_rule->>'id',
      'label', v_best_rule->>'label',
      'delta', v_best_add
    ));
  end if;

  v_raw := v_work + v_add_total;
  v_raw := least(v_max, greatest(v_min, v_raw));
  v_final := public._handicap_round_value(v_raw, v_rounding);

  return jsonb_build_object(
    'base_value', v_orig_base,
    'applied', v_applied,
    'final_value', v_final,
    'warnings', to_jsonb(v_warnings)
  );
end;
$$;

create or replace function public._handicap_compute_one(
  p_policy public.handicap_policies,
  p_club_id uuid,
  p_user_id uuid,
  p_ref timestamptz
)
returns jsonb
language plpgsql
stable
set search_path = public
as $$
declare
  v_priv public.member_private%rowtype;
  v_base numeric := 0;
  v_work numeric;
  v_rule jsonb;
  v_when jsonb;
  v_adj jsonb;
  v_age int;
  v_matched jsonb := '[]'::jsonb;
  v_applied jsonb := '[]'::jsonb;
  v_add_total numeric := 0;
  v_best_add numeric := null;
  v_best_rule jsonb := null;
  v_warnings text[] := '{}';
  v_set numeric := null;
  v_raw numeric;
  v_final numeric;
  v_orig_base numeric;
  v_gender text;
  v_tags text[];
begin
  select * into v_priv
  from public.member_private mp
  where mp.club_id = p_club_id and mp.user_id = p_user_id;

  v_gender := v_priv.gender;
  v_tags := coalesce(v_priv.tags, '{}');

  case p_policy.base
    when 'club_screen' then
      select pr.value into v_base
      from public.player_ratings pr
      where pr.club_id = p_club_id and pr.user_id = p_user_id
        and pr.metric = 'handicap_screen'::public.rating_metric;
    when 'club_field' then
      select pr.value into v_base
      from public.player_ratings pr
      where pr.club_id = p_club_id and pr.user_id = p_user_id
        and pr.metric = 'handicap_field'::public.rating_metric;
    when 'fixed' then
      select mf.value into v_base
      from public.member_fixed_handicaps mf
      where mf.club_id = p_club_id and mf.user_id = p_user_id;
    when 'recent_avg' then
      select avg(pr.value) into v_base
      from (
        select pr2.value
        from public.rating_events re
        join public.player_ratings pr2
          on pr2.club_id = re.club_id and pr2.user_id = re.user_id and pr2.metric = re.metric
        where re.club_id = p_club_id and re.user_id = p_user_id
          and re.metric in ('handicap_screen'::public.rating_metric, 'handicap_field'::public.rating_metric)
        order by re.recorded_at desc
        limit coalesce(p_policy.recent_n, 5)
      ) pr;
    else null;
  end case;

  v_base := coalesce(v_base, 0);
  v_orig_base := v_base;

  for v_rule in select * from jsonb_array_elements(p_policy.rules) loop
    v_when := v_rule->'when';
    if v_when ? 'age_gte' or v_when ? 'age_lt' then
      v_age := public._handicap_member_age(v_priv.birth_year, p_policy.age_basis, p_ref);
      if v_age is null then
        if not ('나이 정보 없음' = any (v_warnings)) then
          v_warnings := array_append(v_warnings, '나이 정보 없음');
        end if;
        continue;
      end if;
      if v_when ? 'age_gte' and v_age < (v_when->>'age_gte')::int then continue; end if;
      if v_when ? 'age_lt' and v_age >= (v_when->>'age_lt')::int then continue; end if;
    end if;
    if v_when ? 'gender' and v_gender is distinct from (v_when->>'gender') then continue; end if;
    if v_when ? 'tag' and not ((v_when->>'tag') = any (v_tags)) then continue; end if;
    v_matched := v_matched || jsonb_build_array(v_rule);
  end loop;

  for v_rule in select * from jsonb_array_elements(v_matched) loop
    v_adj := v_rule->'adjust';
    if v_adj->>'op' = 'set' and v_set is null then
      v_set := (v_adj->>'value')::numeric;
    end if;
  end loop;

  v_work := coalesce(v_set, v_base);

  if v_set is not null then
    v_applied := v_applied || jsonb_build_array(jsonb_build_object(
      'rule_id', (select r->>'id' from jsonb_array_elements(v_matched) r where r->'adjust'->>'op' = 'set' limit 1),
      'label', (select r->>'label' from jsonb_array_elements(v_matched) r where r->'adjust'->>'op' = 'set' limit 1),
      'delta', v_set - v_orig_base
    ));
  end if;

  for v_rule in select * from jsonb_array_elements(v_matched) loop
    v_adj := v_rule->'adjust';
    if v_adj->>'op' <> 'add' then continue; end if;
  if p_policy.combine = 'best_one' then
      if v_best_add is null or (v_adj->>'value')::numeric > v_best_add then
        v_best_add := (v_adj->>'value')::numeric;
        v_best_rule := v_rule;
      end if;
    else
      v_add_total := v_add_total + (v_adj->>'value')::numeric;
      v_applied := v_applied || jsonb_build_array(jsonb_build_object(
        'rule_id', v_rule->>'id',
        'label', v_rule->>'label',
        'delta', (v_adj->>'value')::numeric
      ));
    end if;
  end loop;

  if p_policy.combine = 'best_one' and v_best_rule is not null then
    v_add_total := v_best_add;
    v_applied := v_applied || jsonb_build_array(jsonb_build_object(
      'rule_id', v_best_rule->>'id',
      'label', v_best_rule->>'label',
      'delta', v_best_add
    ));
  end if;

  v_raw := v_work + v_add_total;
  v_raw := least(p_policy.max_value, greatest(p_policy.min_value, v_raw));
  v_final := public._handicap_round_value(v_raw, p_policy.rounding);

  return jsonb_build_object(
    'base_value', v_orig_base,
    'applied', v_applied,
    'final_value', v_final,
    'warnings', to_jsonb(v_warnings)
  );
end;
$$;

create or replace function public._handicap_validate_rules(p_rules jsonb)
returns void
language plpgsql
immutable
as $$
declare
  r jsonb;
begin
  if jsonb_typeof(p_rules) <> 'array' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  for r in select * from jsonb_array_elements(p_rules) loop
    if r->>'id' is null or r->>'label' is null or r->'when' is null or r->'adjust' is null then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    if r->'adjust'->>'op' not in ('add', 'set') then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end loop;
end;
$$;

create or replace function public.upsert_handicap_policy(p_policy jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_club uuid := nullif(p_policy->>'club_id', '')::uuid;
  v_id uuid := nullif(p_policy->>'id', '')::uuid;
  v_name text := nullif(trim(coalesce(p_policy->>'name', '')), '');
  v_rules jsonb := coalesce(p_policy->'rules', '[]'::jsonb);
  v_is_default boolean := coalesce((p_policy->>'is_default')::boolean, false);
begin
  if v_uid is null then raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001'; end if;
  if v_club is null or v_name is null then raise exception 'VALIDATION_FAILED' using errcode = 'P0001'; end if;
  if not public.is_club_admin(v_club) then raise exception 'FORBIDDEN' using errcode = 'P0001'; end if;
  perform public._handicap_validate_rules(v_rules);

  if v_is_default then
    update public.handicap_policies set is_default = false where club_id = v_club and is_default;
  end if;

  if v_id is null then
    insert into public.handicap_policies (
      club_id, name, base, recent_n, rules, combine, min_value, max_value, rounding, age_basis, is_default, updated_by
    ) values (
      v_club,
      v_name,
      coalesce(nullif(p_policy->>'base', ''), 'club_screen'),
      nullif(p_policy->>'recent_n', '')::int,
      v_rules,
      coalesce(nullif(p_policy->>'combine', ''), 'sum'),
      coalesce(nullif(p_policy->>'min_value', '')::numeric, 0),
      coalesce(nullif(p_policy->>'max_value', '')::numeric, 36),
      coalesce(nullif(p_policy->>'rounding', ''), 'round'),
      coalesce(nullif(p_policy->>'age_basis', ''), 'year_end'),
      v_is_default,
      v_uid
    ) returning id into v_id;
  else
    update public.handicap_policies set
      name = v_name,
      base = coalesce(nullif(p_policy->>'base', ''), base),
      recent_n = coalesce(nullif(p_policy->>'recent_n', '')::int, recent_n),
      rules = v_rules,
      combine = coalesce(nullif(p_policy->>'combine', ''), combine),
      min_value = coalesce(nullif(p_policy->>'min_value', '')::numeric, min_value),
      max_value = coalesce(nullif(p_policy->>'max_value', '')::numeric, max_value),
      rounding = coalesce(nullif(p_policy->>'rounding', ''), rounding),
      age_basis = coalesce(nullif(p_policy->>'age_basis', ''), age_basis),
      is_default = case when p_policy ? 'is_default' then v_is_default else is_default end,
      updated_by = v_uid,
      updated_at = now()
    where id = v_id and club_id = v_club;
    if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  end if;
  return v_id;
end;
$$;

create or replace function public.set_member_fixed_handicap(
  p_club_id uuid,
  p_user_id uuid,
  p_value numeric
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001'; end if;
  if not public.is_club_admin(p_club_id) then raise exception 'FORBIDDEN' using errcode = 'P0001'; end if;
  if p_value is null then raise exception 'VALIDATION_FAILED' using errcode = 'P0001'; end if;
  insert into public.member_fixed_handicaps (club_id, user_id, value, set_by)
  values (p_club_id, p_user_id, p_value, v_uid)
  on conflict (club_id, user_id) do update set value = excluded.value, set_by = v_uid, set_at = now();
end;
$$;

create or replace function public.get_handicap_preview(p_event_id uuid, p_policy_id uuid default null)
returns jsonb
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_event public.events%rowtype;
  v_policy public.handicap_policies%rowtype;
  v_rows jsonb := '[]'::jsonb;
  v_comp jsonb;
  r record;
begin
  if v_uid is null then raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001'; end if;
  select * into v_event from public.events where id = p_event_id;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if not public.is_club_admin(v_event.club_id) then raise exception 'FORBIDDEN' using errcode = 'P0001'; end if;

  if p_policy_id is null then
    p_policy_id := v_event.handicap_policy_id;
  end if;
  if p_policy_id is null then
    select id into p_policy_id from public.handicap_policies
    where club_id = v_event.club_id and is_default limit 1;
  end if;
  if p_policy_id is null then raise exception 'VALIDATION_FAILED' using errcode = 'P0001'; end if;

  select * into v_policy from public.handicap_policies where id = p_policy_id and club_id = v_event.club_id;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;

  for r in
    select er.user_id
    from public.event_rsvps er
    where er.event_id = p_event_id and er.status = 'going'
    union
    select cm.user_id
    from public.club_members cm
    where cm.club_id = v_event.club_id and cm.status = 'active'
      and not exists (
        select 1 from public.event_rsvps er2
        where er2.event_id = p_event_id and er2.status = 'going'
      )
  loop
    v_comp := public._handicap_compute_one(v_policy, v_event.club_id, r.user_id, v_event.starts_at);
    v_rows := v_rows || jsonb_build_array(jsonb_build_object(
      'user_id', r.user_id,
      'base', v_comp->'base_value',
      'applied', v_comp->'applied',
      'final', v_comp->'final_value',
      'warnings', v_comp->'warnings'
    ));
  end loop;

  return v_rows;
end;
$$;

create or replace function public.freeze_handicap_snapshot(
  p_event_id uuid,
  p_overrides jsonb default '[]'::jsonb,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_event public.events%rowtype;
  v_policy public.handicap_policies%rowtype;
  v_preview jsonb;
  v_item jsonb;
  v_override jsonb;
  v_user uuid;
  v_final numeric;
  v_reason text;
  v_has_snap boolean;
  v_freeze_reason text := nullif(trim(coalesce(p_reason, '')), '');
  v_lock_days int := 7;
begin
  if v_uid is null then raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001'; end if;
  select * into v_event from public.events where id = p_event_id;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if not public.is_club_admin(v_event.club_id) then raise exception 'FORBIDDEN' using errcode = 'P0001'; end if;
  if v_event.handicap_policy_id is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  select * into v_policy from public.handicap_policies where id = v_event.handicap_policy_id;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;

  -- 시상 확정 후에는 재고정 불가 (0053 award_grants가 있을 때만)
  if to_regclass('public.award_grants') is not null then
    if exists (
      select 1 from public.award_grants g
      where g.event_id = p_event_id and g.status = 'granted'
    ) then
      raise exception 'INVALID_STATE' using errcode = 'P0001';
    end if;
  end if;

  -- 대회일 + N일 지나면 재고정 불가
  if v_event.starts_at + make_interval(days => v_lock_days) < now() then
    select exists(
      select 1 from public.handicap_snapshots hs where hs.event_id = p_event_id
    ) into v_has_snap;
    if v_has_snap then
      raise exception 'INVALID_STATE' using errcode = 'P0001';
    end if;
  end if;

  select exists(
    select 1 from public.handicap_snapshots hs where hs.event_id = p_event_id
  ) into v_has_snap;

  -- 기존 스냅샷이 있으면 재고정 사유 필수 + 감사 로그
  if v_has_snap then
    if v_freeze_reason is null then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    insert into public.audit_logs (club_id, actor_id, action, target, before, after)
    values (
      v_event.club_id,
      v_uid,
      'handicap.refreeze',
      'event:' || p_event_id::text,
      (select jsonb_agg(to_jsonb(hs)) from public.handicap_snapshots hs where hs.event_id = p_event_id),
      jsonb_build_object('reason', v_freeze_reason, 'overrides', coalesce(p_overrides, '[]'::jsonb))
    );
  end if;

  v_preview := public.get_handicap_preview(p_event_id, v_policy.id);

  for v_item in select * from jsonb_array_elements(v_preview) loop
    v_user := (v_item->>'user_id')::uuid;
    v_final := (v_item->>'final')::numeric;
    v_reason := null;

    for v_override in select * from jsonb_array_elements(coalesce(p_overrides, '[]'::jsonb)) loop
      if (v_override->>'user_id')::uuid = v_user then
        v_final := (v_override->>'value')::numeric;
        v_reason := nullif(trim(v_override->>'reason'), '');
        exit;
      end if;
    end loop;

    insert into public.handicap_snapshots (
      event_id, user_id, policy_id, base_value, applied, final_value, overridden_by, override_reason
    ) values (
      p_event_id,
      v_user,
      v_policy.id,
      (v_item->>'base')::numeric,
      coalesce(v_item->'applied', '[]'::jsonb),
      v_final,
      case when v_reason is not null then v_uid else null end,
      v_reason
    )
    on conflict (event_id, user_id) do update set
      policy_id = excluded.policy_id,
      base_value = excluded.base_value,
      applied = excluded.applied,
      final_value = excluded.final_value,
      overridden_by = excluded.overridden_by,
      override_reason = excluded.override_reason,
      created_at = now();
  end loop;
end;
$$;

-- get_tournament_standings: 스냅샷 final_value 우선
create or replace function public.get_tournament_standings(p_event_id uuid, p_mode text default 'gross')
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_club uuid;
  v_mode text := lower(coalesce(p_mode, 'gross'));
  v_rows jsonb;
begin
  if auth.uid() is null then
    raise exception 'UNAUTHORIZED' using errcode = 'P0001';
  end if;
  if v_mode not in ('gross', 'net') then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select e.club_id into v_club from public.events e where e.id = p_event_id;
  if v_club is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_member(v_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  with per_user as (
    select
      gs.user_id,
      min(gs.gross)::int as gross,
      (array_agg(gr.round_kind order by gs.gross, m.played_at))[1] as round_kind
    from public.matches m
    join public.golf_scores gs on gs.match_id = m.id
    join public.golf_rounds gr on gr.match_id = m.id
    where m.event_id = p_event_id
      and m.sport = 'golf'
      and m.status = 'confirmed'
    group by gs.user_id
  ),
  rated as (
    select
      pu.user_id,
      pu.gross,
      coalesce(hs.final_value, pr.value::numeric, 0::numeric) as handicap,
      case
        when hs.event_id is not null then 'policy_snapshot'
        when pu.round_kind = 'screen' then 'handicap_screen'
        else 'handicap_field'
      end as handicap_metric,
      -- applied/base/override는 순위표에 노출하지 않음 (미리보기 RPC·본인 스냅샷만)
      null::jsonb as handicap_applied
    from per_user pu
    left join public.handicap_snapshots hs
      on hs.event_id = p_event_id and hs.user_id = pu.user_id
    left join public.player_ratings pr
      on pr.club_id = v_club
     and pr.user_id = pu.user_id
     and pr.metric = case pu.round_kind
       when 'screen' then 'handicap_screen'::public.rating_metric
       else 'handicap_field'::public.rating_metric
     end
  ),
  scored as (
    select
      r.user_id,
      coalesce(nullif(cm.display_name, ''), p.nickname, '—') as name,
      r.gross,
      r.handicap,
      r.handicap_metric,
      (r.gross - round(r.handicap))::int as net
    from rated r
    join public.profiles p on p.id = r.user_id
    left join public.club_members cm
      on cm.club_id = v_club and cm.user_id = r.user_id
  ),
  ordered as (
    select
      s.*,
      row_number() over (
        order by
          case when v_mode = 'gross' then s.gross else s.net end,
          s.gross,
          s.user_id
      ) as ord
    from scored s
  ),
  ranked as (
    select
      o.*,
      dense_rank() over (
        order by
          case when v_mode = 'gross' then o.gross else o.net end,
          o.gross
      ) as rank
    from ordered o
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'rank', r.rank,
        'user_id', r.user_id,
        'name', r.name,
        'gross', r.gross,
        'handicap', r.handicap,
        'handicap_metric', r.handicap_metric,
        'net', r.net
      )
      order by r.rank, r.gross, r.user_id
    ),
    '[]'::jsonb
  )
  into v_rows
  from ranked r;

  return v_rows;
end;
$$;

revoke all on function public._handicap_member_age(smallint, text, timestamptz) from public, anon, authenticated;
revoke all on function public._handicap_round_value(numeric, text) from public, anon, authenticated;
revoke all on function public._handicap_compute_one(public.handicap_policies, uuid, uuid, timestamptz) from public, anon, authenticated;
revoke all on function public._handicap_validate_rules(jsonb) from public, anon, authenticated;

create or replace function public.get_event_detail(p_event_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_club uuid;
  v_uid uuid := auth.uid();
begin
  select club_id into v_club from public.events where id = p_event_id;
  if v_club is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_member(v_club) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  return (
    select jsonb_build_object(
      'event', jsonb_build_object(
        'id', e.id,
        'club_id', e.club_id,
        'title', e.title,
        'starts_at', e.starts_at,
        'ends_at', e.ends_at,
        'place_name', e.place_name,
        'place_url', e.place_url,
        'capacity', e.capacity,
        'rsvp_deadline', e.rsvp_deadline,
        'kind', e.kind,
        'handicap_policy_id', e.handicap_policy_id
      ),
      'my_rsvp', (
        select jsonb_build_object('status', r.status, 'waitlist_pos', r.waitlist_pos)
        from event_rsvps r where r.event_id = e.id and r.user_id = v_uid
      ),
      'going', coalesce((
        select jsonb_agg(jsonb_build_object(
          'user_id', r.user_id,
          'name', coalesce(nullif(cm.display_name, ''), p.nickname)
        ) order by r.responded_at)
        from event_rsvps r
        join profiles p on p.id = r.user_id
        left join club_members cm on cm.club_id = e.club_id and cm.user_id = r.user_id
        where r.event_id = e.id and r.status = 'going'
      ), '[]'::jsonb),
      'going_count', (select count(*)::int from event_rsvps r where r.event_id = e.id and r.status = 'going'),
      'waitlist_count', (select count(*)::int from event_rsvps r where r.event_id = e.id and r.status = 'waitlist')
    )
    from events e where e.id = p_event_id
  );
end;
$$;

create or replace function public.set_event_handicap_policy(p_event_id uuid, p_policy_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event public.events%rowtype;
  v_policy public.handicap_policies%rowtype;
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001'; end if;
  select * into v_event from public.events where id = p_event_id;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if not public.is_club_admin(v_event.club_id) then raise exception 'FORBIDDEN' using errcode = 'P0001'; end if;
  select * into v_policy from public.handicap_policies where id = p_policy_id and club_id = v_event.club_id;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  update public.events set handicap_policy_id = p_policy_id, updated_at = now() where id = p_event_id;
end;
$$;

revoke all on function public.upsert_handicap_policy(jsonb) from public, anon, authenticated;
revoke all on function public.set_member_fixed_handicap(uuid, uuid, numeric) from public, anon, authenticated;
revoke all on function public.get_handicap_preview(uuid, uuid) from public, anon, authenticated;
revoke all on function public._handicap_compute_pure(jsonb, jsonb, timestamptz) from public, anon, authenticated;
revoke all on function public.freeze_handicap_snapshot(uuid, jsonb, text) from public, anon, authenticated;

grant execute on function public.upsert_handicap_policy(jsonb) to authenticated;
grant execute on function public.set_member_fixed_handicap(uuid, uuid, numeric) to authenticated;
grant execute on function public.get_handicap_preview(uuid, uuid) to authenticated;
grant execute on function public.freeze_handicap_snapshot(uuid, jsonb, text) to authenticated;
revoke all on function public.set_event_handicap_policy(uuid, uuid) from public, anon, authenticated;
grant execute on function public.set_event_handicap_policy(uuid, uuid) to authenticated;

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
    ('handicap_snapshots', 'overridden_by')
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

-- composite-key 목록 (PK/UNIQUE 열 가드)
create or replace function public.merge_member_composite_key_targets()
returns table(table_name text, column_name text)
language sql
immutable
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
    ('handicap_snapshots', 'user_id')
$$;


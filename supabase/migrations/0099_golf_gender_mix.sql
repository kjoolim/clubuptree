-- T-055y: 골프 조편성 성별 구성 (soft gender_mix) + club_settings 기본값 + list_group_handicaps.gender
-- gender는 member_private(민감)이므로 can_make_teams 권한자만 list_group_handicaps로 본다

alter table public.club_settings
  add column if not exists golf_gender_mix_default text not null default 'any'
    check (golf_gender_mix_default in ('any', 'same', 'mixed'));

comment on column public.club_settings.golf_gender_mix_default is
  '골프 조편성 성별 구성 기본값: any(무관)·same(동성 우선)·mixed(혼성 우선)';

-- 반환 타입 변경: drop 후 재생성
drop function if exists public.list_group_handicaps(uuid);

create or replace function public.list_group_handicaps(p_event uuid)
returns table (user_id uuid, handicap numeric, source text, provisional boolean, gender text)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_club uuid;
  v_metric public.rating_metric;
  v_sport public.sport_code;
  v_has_attendance boolean;
begin
  if auth.uid() is null then
    raise exception 'UNAUTHORIZED' using errcode = 'P0001';
  end if;

  select e.club_id,
         case when e.round_kind = 'field' then 'handicap_field' else 'handicap_screen' end::public.rating_metric,
         c.sport
    into v_club, v_metric, v_sport
  from public.events e
  join public.clubs c on c.id = e.club_id
  where e.id = p_event;
  if v_club is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.can_make_teams(p_event) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  if v_sport = 'golf' then
    return query
    select ids.user_id,
           coalesce(hs.final_value, pr.value),
           case
             when hs.user_id is not null then 'snapshot'
             when pr.user_id is not null then v_metric::text
             else null
           end,
           case
             when hs.user_id is not null then false
             when pr.user_id is not null then pr.provisional
             else true
           end,
           mp.gender
    from (
      select a.user_id from public.attendance a where a.event_id = p_event
      union
      select r.user_id from public.event_rsvps r
      where r.event_id = p_event and r.status = 'going'
    ) ids
    left join public.handicap_snapshots hs on hs.event_id = p_event and hs.user_id = ids.user_id
    left join public.player_ratings pr
      on pr.club_id = v_club and pr.user_id = ids.user_id and pr.metric = v_metric
    left join public.member_private mp
      on mp.club_id = v_club and mp.user_id = ids.user_id;
    return;
  end if;

  select exists (
    select 1 from public.attendance a where a.event_id = p_event
  ) into v_has_attendance;

  if v_has_attendance then
    return query
    select a.user_id,
           coalesce(hs.final_value, pr.value),
           case
             when hs.user_id is not null then 'snapshot'
             when pr.user_id is not null then v_metric::text
             else null
           end,
           case
             when hs.user_id is not null then false
             when pr.user_id is not null then pr.provisional
             else true
           end,
           mp.gender
    from public.attendance a
    left join public.handicap_snapshots hs on hs.event_id = p_event and hs.user_id = a.user_id
    left join public.player_ratings pr
      on pr.club_id = v_club and pr.user_id = a.user_id and pr.metric = v_metric
    left join public.member_private mp
      on mp.club_id = v_club and mp.user_id = a.user_id
    where a.event_id = p_event;
    return;
  end if;

  return query
  select r.user_id,
         coalesce(hs.final_value, pr.value),
         case
           when hs.user_id is not null then 'snapshot'
           when pr.user_id is not null then v_metric::text
           else null
         end,
         case
           when hs.user_id is not null then false
           when pr.user_id is not null then pr.provisional
           else true
         end,
         mp.gender
  from public.event_rsvps r
  left join public.handicap_snapshots hs on hs.event_id = p_event and hs.user_id = r.user_id
  left join public.player_ratings pr
    on pr.club_id = v_club and pr.user_id = r.user_id and pr.metric = v_metric
  left join public.member_private mp
    on mp.club_id = v_club and mp.user_id = r.user_id
  where r.event_id = p_event
    and r.status = 'going';
end;
$$;

revoke all on function public.list_group_handicaps(uuid) from public, anon, authenticated;
grant execute on function public.list_group_handicaps(uuid) to authenticated;

create or replace function public.update_club_settings(p_club_id uuid, p_patch jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.club_settings%rowtype;
  v_key text;
  v_allowed text[] := array[
    'join_mode','invite_policy','require_real_name','require_bylaw_consent','visibility','public_slug',
    'auto_confirm_hours','team_making_policy','jokgu_players','jokgu_sets_to_win',
    'jokgu_points_per_set','jokgu_deuce_cap','operation_mode','readonly_share',
    'golf_tee_interval_min','golf_split_min_groups','golf_course_labels','golf_gender_mix_default',
    'bm_formats','bm_grades','bm_rules',
    'group_reveal_default','group_makers','match_chair_ids'
  ];
  v_interval int;
  v_split int;
  v_labels text[];
  v_formats jsonb;
  v_grades text[];
  v_rules jsonb;
  v_makers uuid[];
  v_chairs uuid[];
  v_reveal public.group_reveal_mode;
  v_gender_mix text;
begin
  if not public.is_club_admin(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  for v_key in select jsonb_object_keys(p_patch) loop
    if not (v_key = any (v_allowed)) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end loop;

  if p_patch ? 'golf_tee_interval_min' then
    if jsonb_typeof(p_patch->'golf_tee_interval_min') <> 'number' then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    v_interval := (p_patch->>'golf_tee_interval_min')::numeric;
    if v_interval::numeric <> (p_patch->>'golf_tee_interval_min')::numeric
       or v_interval not between 5 and 15 then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end if;

  if p_patch ? 'golf_split_min_groups' then
    if jsonb_typeof(p_patch->'golf_split_min_groups') <> 'number' then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    v_split := (p_patch->>'golf_split_min_groups')::numeric;
    if v_split::numeric <> (p_patch->>'golf_split_min_groups')::numeric
       or v_split not between 2 and 30 then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end if;

  if p_patch ? 'golf_course_labels' then
    if jsonb_typeof(p_patch->'golf_course_labels') <> 'array'
       or jsonb_array_length(p_patch->'golf_course_labels') <> 2
       or exists (
         select 1 from jsonb_array_elements(p_patch->'golf_course_labels') e
         where jsonb_typeof(e) <> 'string'
       ) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    v_labels := array(
      select btrim(x) from jsonb_array_elements_text(p_patch->'golf_course_labels') with ordinality as t(x, n)
      order by n
    );
    if char_length(v_labels[1]) not between 1 and 20 or char_length(v_labels[2]) not between 1 and 20 then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end if;

  if p_patch ? 'bm_formats' then
    v_formats := p_patch->'bm_formats';
    if not public._bm_validate_formats(v_formats) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    v_formats := (
      select jsonb_agg(
        jsonb_build_object(
          'id', btrim(e->>'id'),
          'label', btrim(e->>'label'),
          'points', (e->>'points')::int,
          'games_to_win', (e->>'games_to_win')::int,
          'deuce_cap', case
            when e ? 'deuce_cap' and e->'deuce_cap' is not null and jsonb_typeof(e->'deuce_cap') = 'number'
              then (e->>'deuce_cap')::int
            else null
          end
        )
        order by ord
      )
      from jsonb_array_elements(v_formats) with ordinality as t(e, ord)
    );
  end if;

  if p_patch ? 'bm_grades' then
    if jsonb_typeof(p_patch->'bm_grades') <> 'array' then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    v_grades := array(
      select btrim(x) from jsonb_array_elements_text(p_patch->'bm_grades') with ordinality as t(x, n)
      order by n
    );
    if not public._bm_validate_grades(v_grades) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    if exists (
      select 1 from public.member_grades mg
      where mg.club_id = p_club_id
        and not (mg.grade = any (v_grades))
    ) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end if;

  if p_patch ? 'bm_rules' then
    v_rules := p_patch->'bm_rules';
    if not public._bm_validate_rules(v_rules) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end if;

  if p_patch ? 'group_reveal_default' then
    begin
      v_reveal := (p_patch->>'group_reveal_default')::public.group_reveal_mode;
    exception
      when invalid_text_representation then
        raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end;
  end if;

  if p_patch ? 'group_makers' then
    if jsonb_typeof(p_patch->'group_makers') <> 'array' then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    begin
      v_makers := array(
        select distinct x::uuid
        from jsonb_array_elements_text(p_patch->'group_makers') as t(x)
      );
    exception
      when invalid_text_representation then
        raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end;
    if cardinality(v_makers) > 200 then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    if exists (
      select 1 from unnest(v_makers) as u
      where not exists (
        select 1 from public.club_members m
        where m.club_id = p_club_id and m.user_id = u and m.status = 'active'
      )
    ) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end if;

  if p_patch ? 'golf_gender_mix_default' then
    if jsonb_typeof(p_patch->'golf_gender_mix_default') <> 'string' then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    v_gender_mix := p_patch->>'golf_gender_mix_default';
    if v_gender_mix not in ('any', 'same', 'mixed') then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end if;

  if p_patch ? 'match_chair_ids' then
    if jsonb_typeof(p_patch->'match_chair_ids') <> 'array' then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    begin
      v_chairs := array(
        select distinct x::uuid
        from jsonb_array_elements_text(p_patch->'match_chair_ids') as t(x)
      );
    exception
      when invalid_text_representation then
        raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end;
    if cardinality(v_chairs) > 20 then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    if exists (
      select 1 from unnest(v_chairs) as u
      where not exists (
        select 1 from public.club_members m
        where m.club_id = p_club_id and m.user_id = u and m.status = 'active'
      )
    ) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end if;

  update public.club_settings s
  set
    join_mode = coalesce(p_patch->>'join_mode', s.join_mode),
    invite_policy = coalesce(p_patch->>'invite_policy', s.invite_policy),
    require_real_name = coalesce((p_patch->>'require_real_name')::boolean, s.require_real_name),
    require_bylaw_consent = coalesce((p_patch->>'require_bylaw_consent')::boolean, s.require_bylaw_consent),
    visibility = coalesce(p_patch->>'visibility', s.visibility),
    public_slug = case when p_patch ? 'public_slug' then nullif(p_patch->>'public_slug','') else s.public_slug end,
    auto_confirm_hours = coalesce((p_patch->>'auto_confirm_hours')::int, s.auto_confirm_hours),
    team_making_policy = coalesce((p_patch->>'team_making_policy')::public.team_policy, s.team_making_policy),
    jokgu_players = coalesce((p_patch->>'jokgu_players')::int, s.jokgu_players),
    jokgu_sets_to_win = coalesce((p_patch->>'jokgu_sets_to_win')::int, s.jokgu_sets_to_win),
    jokgu_points_per_set = coalesce((p_patch->>'jokgu_points_per_set')::int, s.jokgu_points_per_set),
    jokgu_deuce_cap = case when p_patch ? 'jokgu_deuce_cap' then (p_patch->>'jokgu_deuce_cap')::int else s.jokgu_deuce_cap end,
    operation_mode = coalesce(p_patch->>'operation_mode', s.operation_mode),
    readonly_share = coalesce(p_patch->>'readonly_share', s.readonly_share),
    golf_tee_interval_min = coalesce(v_interval::smallint, s.golf_tee_interval_min),
    golf_split_min_groups = coalesce(v_split::smallint, s.golf_split_min_groups),
    golf_course_labels = coalesce(v_labels, s.golf_course_labels),
    golf_gender_mix_default = coalesce(v_gender_mix, s.golf_gender_mix_default),
    bm_formats = coalesce(v_formats, s.bm_formats),
    bm_grades = coalesce(v_grades, s.bm_grades),
    bm_rules = coalesce(v_rules, s.bm_rules),
    group_reveal_default = coalesce(v_reveal, s.group_reveal_default),
    group_makers = coalesce(v_makers, s.group_makers),
    updated_at = now()
  where s.club_id = p_club_id
  returning * into v_row;

  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;

  if p_patch ? 'match_chair_ids' then
    update public.club_members m
    set match_chair = (m.user_id = any (v_chairs))
    where m.club_id = p_club_id;
  end if;

  insert into public.audit_logs (club_id, actor_id, action, target, after)
  values (p_club_id, auth.uid(), 'settings.update', p_club_id::text, p_patch);

  return to_jsonb(v_row);
end;
$$;
revoke all on function public.update_club_settings(uuid, jsonb) from public, anon;
grant execute on function public.update_club_settings(uuid, jsonb) to authenticated;

-- T-018: update_club_settings (운영 방식·회원 공개 범위 포함). FR-A25: 기록 테이블 미수정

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
    'join_mode','invite_policy','require_real_name','visibility','public_slug',
    'auto_confirm_hours','team_making_policy','jokgu_players','jokgu_sets_to_win',
    'jokgu_points_per_set','jokgu_deuce_cap','operation_mode','readonly_share'
  ];
begin
  if not public.is_club_admin(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  for v_key in select jsonb_object_keys(p_patch) loop
    if not (v_key = any (v_allowed)) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  end loop;

  update public.club_settings s
  set
    join_mode = coalesce(p_patch->>'join_mode', s.join_mode),
    invite_policy = coalesce(p_patch->>'invite_policy', s.invite_policy),
    require_real_name = coalesce((p_patch->>'require_real_name')::boolean, s.require_real_name),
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
    updated_at = now()
  where s.club_id = p_club_id
  returning * into v_row;

  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;

  -- FR-A25: 설정만 갱신. 경기·출석·시상 등 기록 테이블은 건드리지 않음
  insert into public.audit_logs (club_id, actor_id, action, target, after)
  values (p_club_id, auth.uid(), 'settings.update', p_club_id::text, p_patch);

  return to_jsonb(v_row);
end;
$$;

grant execute on function public.update_club_settings(uuid, jsonb) to authenticated;

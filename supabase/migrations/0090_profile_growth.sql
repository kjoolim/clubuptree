-- T-053: 레벨업 축하 1회 · 내 프로필 (FR-C01, SCR-502·504)
-- club_members.celebrated_level, get_my_growth, ack_level_celebration
-- migration 0090 (main 0089+1, T-060 rules 다음)

-- ══════════════════════════════════════════════════════════════
-- 1. 축하를 본 레벨 (기존 회원은 지금 레벨까지 본 것으로 채운다)
-- ══════════════════════════════════════════════════════════════

alter table public.club_members
  add column celebrated_level int not null default 1;

update public.club_members
set celebrated_level = level
where celebrated_level <> level;

alter table public.club_members
  add constraint club_members_celebrated_level_check
  check (celebrated_level >= 1 and celebrated_level <= level);

comment on column public.club_members.celebrated_level is
  'SCR-504 축하 모달을 확인한 레벨. level보다 작으면 다음 실행에 1회 (FR-C01). 서버·RPC만 갱신.';

-- ══════════════════════════════════════════════════════════════
-- 2. 내 성장 (본인 활성 클럽: 레벨·XP·배지·기록·미확인 축하)
-- ══════════════════════════════════════════════════════════════

create or replace function public.get_my_growth()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'UNAUTHORIZED' using errcode = 'P0001';
  end if;

  return coalesce((
    select jsonb_agg(x.obj order by x.name)
    from (
      select
        c.name,
        jsonb_build_object(
          'club_id', c.id,
          'name', c.name,
          'sport', c.sport,
          'level', m.level,
          'xp', m.xp,
          'celebrated_level', m.celebrated_level,
          'pending', m.level > m.celebrated_level,
          'xp_floor', coalesce((
            select t.xp_required from public.level_thresholds t where t.level = m.level
          ), 0),
          'xp_next', (
            select t.xp_required from public.level_thresholds t where t.level = m.level + 1
          ),
          'badges', coalesce((
            select jsonb_agg(jsonb_build_object(
              'id', b.id,
              'code', b.code,
              'name_key', b.name_key,
              'icon', b.icon,
              'featured', ub.featured,
              'earned_at', ub.earned_at
            ) order by ub.featured desc, ub.earned_at desc)
            from public.user_badges ub
            join public.badges b on b.id = ub.badge_id
            where ub.club_id = m.club_id and ub.user_id = m.user_id
          ), '[]'::jsonb),
          'records', jsonb_build_object(
            'attendance', (
              select count(*)::int
              from public.attendance a
              join public.events e on e.id = a.event_id
              where e.club_id = m.club_id and a.user_id = m.user_id
            ),
            'games', (
              select count(*)::int
              from public.match_participants mp
              join public.matches mt on mt.id = mp.match_id
              where mt.club_id = m.club_id
                and mt.status = 'confirmed'
                and mp.user_id = m.user_id
            ),
            'wins', (
              select count(*)::int
              from public.match_participants mp
              join public.matches mt on mt.id = mp.match_id
              where mt.club_id = m.club_id
                and mt.status = 'confirmed'
                and mp.user_id = m.user_id
                and mp.result = 1
            )
          )
        ) as obj
      from public.club_members m
      join public.clubs c on c.id = m.club_id
      where m.user_id = v_uid and m.status = 'active'
    ) x
  ), '[]'::jsonb);
end;
$$;

-- ══════════════════════════════════════════════════════════════
-- 3. 축하 확인 (본인 행만, 현재 레벨까지 한 번에)
-- ══════════════════════════════════════════════════════════════

create or replace function public.ack_level_celebration(p_club_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_level int;
begin
  if v_uid is null then
    raise exception 'UNAUTHORIZED' using errcode = 'P0001';
  end if;
  if p_club_id is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if not public.is_club_member(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  update public.club_members
  set celebrated_level = level
  where club_id = p_club_id and user_id = v_uid and status = 'active'
  returning level into v_level;

  if v_level is null then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  return jsonb_build_object('level', v_level, 'celebrated_level', v_level);
end;
$$;

revoke all on function public.get_my_growth() from public, anon, authenticated;
revoke all on function public.ack_level_celebration(uuid) from public, anon, authenticated;
grant execute on function public.get_my_growth() to authenticated;
grant execute on function public.ack_level_celebration(uuid) to authenticated;

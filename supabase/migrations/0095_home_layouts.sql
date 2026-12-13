-- T-066: 클럽 홈 블록·편집 RPC (FR-E01~E04, FLOW-12, SCR-101·106)
-- 번호 0095: main 마지막은 0094_bylaw_votes. 테이블은 0002에 있음.
-- 블록 9종(02_IA §5), 초안 저장·게시·되돌리기. 커버 사진 업로드는 T-070+.

-- 초안은 클럽당 1건
create unique index if not exists one_draft_layout
  on public.home_layouts (club_id) where status = 'draft';

-- 템플릿별 기본 9블록 (02 §5 ON/OFF + FR-E03 순서)
create or replace function public.default_home_blocks(p_template text)
returns jsonb
language sql
immutable
set search_path = public
as $$
  select case coalesce(nullif(p_template, ''), 'event_first')
    when 'ranking_first' then
      '[
        {"key":"ranking_top","enabled":true,"ord":1,"config":{}},
        {"key":"next_event","enabled":true,"ord":2,"config":{}},
        {"key":"hall_of_fame","enabled":true,"ord":3,"config":{}},
        {"key":"pinned_notice","enabled":true,"ord":4,"config":{}},
        {"key":"activity_feed","enabled":true,"ord":5,"config":{}},
        {"key":"gallery","enabled":true,"ord":6,"config":{}},
        {"key":"rules_shortcut","enabled":true,"ord":7,"config":{}},
        {"key":"dues_status","enabled":true,"ord":8,"config":{}},
        {"key":"custom_text","enabled":false,"ord":9,"config":{}}
      ]'::jsonb
    when 'community_first' then
      '[
        {"key":"activity_feed","enabled":true,"ord":1,"config":{}},
        {"key":"gallery","enabled":true,"ord":2,"config":{}},
        {"key":"next_event","enabled":true,"ord":3,"config":{}},
        {"key":"pinned_notice","enabled":true,"ord":4,"config":{}},
        {"key":"ranking_top","enabled":true,"ord":5,"config":{}},
        {"key":"rules_shortcut","enabled":true,"ord":6,"config":{}},
        {"key":"dues_status","enabled":true,"ord":7,"config":{}},
        {"key":"hall_of_fame","enabled":false,"ord":8,"config":{}},
        {"key":"custom_text","enabled":false,"ord":9,"config":{}}
      ]'::jsonb
    else
      '[
        {"key":"next_event","enabled":true,"ord":1,"config":{}},
        {"key":"pinned_notice","enabled":true,"ord":2,"config":{}},
        {"key":"gallery","enabled":true,"ord":3,"config":{}},
        {"key":"ranking_top","enabled":true,"ord":4,"config":{}},
        {"key":"activity_feed","enabled":true,"ord":5,"config":{}},
        {"key":"rules_shortcut","enabled":true,"ord":6,"config":{}},
        {"key":"dues_status","enabled":true,"ord":7,"config":{}},
        {"key":"hall_of_fame","enabled":false,"ord":8,"config":{}},
        {"key":"custom_text","enabled":false,"ord":9,"config":{}}
      ]'::jsonb
  end;
$$;

-- 입력 blocks를 정규화·검증. ranking_top3 → ranking_top. 누락 키는 기본 OFF로 뒤에 붙임.
create or replace function public.normalize_home_blocks(p_blocks jsonb)
returns jsonb
language plpgsql
immutable
set search_path = public
as $$
declare
  v_allowed text[] := array[
    'next_event','pinned_notice','ranking_top','activity_feed','hall_of_fame',
    'gallery','rules_shortcut','dues_status','custom_text'
  ];
  v_item jsonb;
  v_key text;
  v_canon text;
  v_enabled boolean;
  v_config jsonb;
  v_text text;
  v_seen text[] := '{}';
  v_out jsonb := '[]'::jsonb;
  v_ord int := 0;
  v_missing text;
begin
  if p_blocks is null or jsonb_typeof(p_blocks) <> 'array' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_blocks) < 1 or jsonb_array_length(p_blocks) > 20 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  for v_item in select value from jsonb_array_elements(p_blocks)
  loop
    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    v_key := nullif(btrim(coalesce(v_item->>'key', '')), '');
    if v_key is null then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    v_canon := case when v_key = 'ranking_top3' then 'ranking_top' else v_key end;
    if not (v_canon = any (v_allowed)) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    if v_canon = any (v_seen) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    v_seen := array_append(v_seen, v_canon);

    v_enabled := coalesce((v_item->>'enabled')::boolean, false);
    v_config := coalesce(v_item->'config', '{}'::jsonb);
    if jsonb_typeof(v_config) <> 'object' then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    if v_canon = 'custom_text' then
      v_text := coalesce(v_config->>'text', '');
      if char_length(v_text) > 500 then
        raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
      end if;
      v_config := jsonb_build_object('text', v_text);
    else
      v_config := '{}'::jsonb;
    end if;

    v_ord := v_ord + 1;
    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'key', v_canon,
      'enabled', v_enabled,
      'ord', v_ord,
      'config', v_config
    ));
  end loop;

  foreach v_missing in array v_allowed
  loop
    if not (v_missing = any (v_seen)) then
      v_ord := v_ord + 1;
      v_out := v_out || jsonb_build_array(jsonb_build_object(
        'key', v_missing,
        'enabled', false,
        'ord', v_ord,
        'config', '{}'::jsonb
      ));
    end if;
  end loop;

  return v_out;
end;
$$;

revoke all on function public.normalize_home_blocks(jsonb) from public, anon, authenticated;
grant execute on function public.normalize_home_blocks(jsonb) to authenticated;

-- 편집기용: published + draft + 되돌리기 가능 여부 (FR-E02·E04)
create or replace function public.get_home_layout(p_club_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_admin boolean;
  v_pub public.home_layouts%rowtype;
  v_draft public.home_layouts%rowtype;
  v_can_revert boolean := false;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if p_club_id is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if not public.is_club_member(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  v_admin := public.is_club_admin(p_club_id);

  select * into v_pub
  from public.home_layouts
  where club_id = p_club_id and status = 'published'
  limit 1;

  if v_admin then
    select * into v_draft
    from public.home_layouts
    where club_id = p_club_id and status = 'draft'
    order by created_at desc
    limit 1;

    select exists (
      select 1 from public.home_layouts
      where club_id = p_club_id and status = 'archived'
    ) into v_can_revert;
  end if;

  return jsonb_build_object(
    'published', case when v_pub.id is null then null else jsonb_build_object(
      'id', v_pub.id,
      'blocks', v_pub.blocks,
      'template', v_pub.template,
      'published_at', v_pub.published_at
    ) end,
    'draft', case
      when not v_admin or v_draft.id is null then null
      else jsonb_build_object(
        'id', v_draft.id,
        'blocks', v_draft.blocks,
        'template', v_draft.template,
        'created_at', v_draft.created_at
      )
    end,
    'can_revert', coalesce(v_can_revert, false),
    'is_admin', v_admin
  );
end;
$$;

create or replace function public.save_home_layout_draft(
  p_club_id uuid,
  p_blocks jsonb,
  p_template text default null,
  p_expected_version uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
  v_blocks jsonb;
  v_template text;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if p_club_id is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  v_blocks := public.normalize_home_blocks(p_blocks);

  if p_template is not null and btrim(p_template) <> '' then
    v_template := btrim(p_template);
    if v_template not in ('event_first', 'ranking_first', 'community_first') then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  else
    select template into v_template
    from public.home_layouts
    where club_id = p_club_id and status = 'published'
    limit 1;
    v_template := coalesce(v_template, 'event_first');
  end if;

  select id into v_id
  from public.home_layouts
  where club_id = p_club_id and status = 'draft'
  limit 1;

  if p_expected_version is not null then
    if v_id is null or v_id <> p_expected_version then
      raise exception 'CONFLICT' using errcode = 'P0001';
    end if;
  end if;

  if v_id is null then
    insert into public.home_layouts (club_id, status, blocks, template)
    values (p_club_id, 'draft', v_blocks, v_template)
    returning id into v_id;
  else
    update public.home_layouts
    set blocks = v_blocks,
        template = v_template
    where id = v_id;
  end if;

  return v_id;
end;
$$;

create or replace function public.publish_home_layout(p_layout_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.home_layouts%rowtype;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if p_layout_id is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  select * into v_row from public.home_layouts where id = p_layout_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(v_row.club_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_row.status <> 'draft' then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;

  -- 1단계 되돌리기만 지원: 이전 archived 폐기 후 현재 published 보관
  delete from public.home_layouts
  where club_id = v_row.club_id and status = 'archived';

  update public.home_layouts
  set status = 'archived'
  where club_id = v_row.club_id and status = 'published';

  update public.home_layouts
  set status = 'published',
      published_by = v_uid,
      published_at = now()
  where id = p_layout_id;

  insert into public.audit_logs (club_id, actor_id, action, target, after)
  values (
    v_row.club_id,
    v_uid,
    'home.publish',
    p_layout_id::text,
    jsonb_build_object('template', v_row.template)
  );
end;
$$;

create or replace function public.revert_home_layout(p_club_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_prev uuid;
  v_cur uuid;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if p_club_id is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(p_club_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  select id into v_prev
  from public.home_layouts
  where club_id = p_club_id and status = 'archived'
  order by coalesce(published_at, created_at) desc
  limit 1;

  if v_prev is null then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;

  select id into v_cur
  from public.home_layouts
  where club_id = p_club_id and status = 'published'
  limit 1;

  -- 직전 archived → published, 방금 쓰던 published는 폐기(추가 되돌리기 없음)
  if v_cur is not null then
    delete from public.home_layouts where id = v_cur;
  end if;

  update public.home_layouts
  set status = 'published',
      published_by = v_uid,
      published_at = now()
  where id = v_prev;

  -- 진행 중 초안·남은 archived 폐기
  delete from public.home_layouts
  where club_id = p_club_id and status in ('draft', 'archived');

  insert into public.audit_logs (club_id, actor_id, action, target, after)
  values (
    p_club_id,
    v_uid,
    'home.revert',
    v_prev::text,
    jsonb_build_object('from', v_cur, 'to', v_prev)
  );
end;
$$;

revoke all on function public.get_home_layout(uuid) from public, anon, authenticated;
revoke all on function public.save_home_layout_draft(uuid, jsonb, text, uuid) from public, anon, authenticated;
revoke all on function public.publish_home_layout(uuid) from public, anon, authenticated;
revoke all on function public.revert_home_layout(uuid) from public, anon, authenticated;

grant execute on function public.get_home_layout(uuid) to authenticated;
grant execute on function public.save_home_layout_draft(uuid, jsonb, text, uuid) to authenticated;
grant execute on function public.publish_home_layout(uuid) to authenticated;
grant execute on function public.revert_home_layout(uuid) to authenticated;

-- home_layouts는 RPC 전용 쓰기 — 테이블 write grant 없음 (0020 SELECT만 유지)

-- T-062: 로컬 규칙 편집 RPC (FR-D03~D05, 05_API §2.6)
-- 테이블은 0089. 쓰기는 RPC만 (grant 없음). 이력·확인·rules.changed 알림.

comment on table public.local_rules is
  '클럽 로컬 규칙 (FR-D03). 클라이언트 쓰기는 없고 upsert_local_rule RPC만 (T-062)';

create or replace function public.local_rule_normalize_scope(p_scope text[])
returns text[]
language sql
immutable
parallel safe
set search_path = public
as $$
  select case
    when p_scope is null or cardinality(p_scope) = 0 or 'all' = any (p_scope)
      then array['all']::text[]
    else coalesce((
      select array_agg(s order by s)
      from unnest(array['screen','field','tournament','regular']::text[]) as s
      where s = any (p_scope)
    ), array['all']::text[])
  end;
$$;

create or replace function public.local_rule_value_ok(p_schema jsonb, p_value jsonb)
returns boolean
language plpgsql
immutable
set search_path = public
as $$
declare
  v_type text;
  v_raw jsonb;
  v_n numeric;
  v_min numeric;
  v_max numeric;
  v_text text;
begin
  if p_schema is null or p_value is null then
    return false;
  end if;
  v_type := p_schema->>'type';
  if jsonb_typeof(p_value) = 'object' and p_value ? 'value' then
    v_raw := p_value->'value';
  else
    v_raw := p_value;
  end if;
  if v_type = 'bool' then
    return jsonb_typeof(v_raw) = 'boolean';
  end if;
  if v_type = 'text' then
    if jsonb_typeof(v_raw) <> 'string' then
      return false;
    end if;
    v_text := v_raw #>> '{}';
    return char_length(v_text) between 1 and 80;
  end if;
  if v_type = 'int' then
    if jsonb_typeof(v_raw) <> 'number' then
      return false;
    end if;
    v_n := (v_raw #>> '{}')::numeric;
    if v_n <> trunc(v_n) then
      return false;
    end if;
    v_min := coalesce((p_schema->>'min')::numeric, v_n);
    v_max := coalesce((p_schema->>'max')::numeric, v_n);
    return v_n >= v_min and v_n <= v_max;
  end if;
  return false;
end;
$$;

create or replace function public.local_rule_wrap_value(p_value jsonb)
returns jsonb
language sql
immutable
parallel safe
set search_path = public
as $$
  select case
    when p_value is null or p_value = 'null'::jsonb then null
    when jsonb_typeof(p_value) = 'object' and p_value ? 'value' then p_value
    else jsonb_build_object('value', p_value)
  end;
$$;

create or replace function public.upsert_local_rule(p_club uuid, p_rule jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
  v_title text;
  v_body text;
  v_scope text[];
  v_value jsonb;
  v_template uuid;
  v_related uuid;
  v_active boolean;
  v_sport public.sport_code;
  v_tsport public.sport_code;
  v_schema jsonb;
  v_version int;
  v_prev public.local_rules%rowtype;
  v_snapshot jsonb;
  v_now timestamptz := public.app_now();
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if p_club is null or p_rule is null or jsonb_typeof(p_rule) <> 'object' then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if not public.is_club_admin(p_club) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  select c.sport into v_sport from public.clubs c where c.id = p_club;
  if v_sport is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;

  begin
    v_id := nullif(trim(coalesce(p_rule->>'id', '')), '')::uuid;
    v_template := case
      when p_rule ? 'template_id' then nullif(trim(coalesce(p_rule->>'template_id', '')), '')::uuid
      else null
    end;
    v_related := case
      when p_rule ? 'related_article_id'
        then nullif(trim(coalesce(p_rule->>'related_article_id', '')), '')::uuid
      else null
    end;
  exception
    when invalid_text_representation then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end;

  if v_id is not null then
    select * into v_prev from public.local_rules where id = v_id and club_id = p_club;
    if not found then
      raise exception 'NOT_FOUND' using errcode = 'P0001';
    end if;
    if not (p_rule ? 'template_id') then
      v_template := v_prev.template_id;
    end if;
    if not (p_rule ? 'related_article_id') then
      v_related := v_prev.related_article_id;
    end if;
  end if;

  v_title := nullif(trim(coalesce(p_rule->>'title', '')), '');
  v_body := nullif(trim(coalesce(p_rule->>'body', '')), '');
  if v_title is null or char_length(v_title) > 80 or v_body is null or char_length(v_body) > 4000 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  if p_rule ? 'scope' and jsonb_typeof(p_rule->'scope') = 'array' then
    select coalesce(array_agg(x), '{}') into v_scope
    from jsonb_array_elements_text(p_rule->'scope') as x;
    if exists (
      select 1 from unnest(v_scope) s
      where s is not null
        and s <> all (array['all','screen','field','tournament','regular']::text[])
    ) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  elsif v_prev.id is not null then
    v_scope := v_prev.scope;
  else
    v_scope := array['all']::text[];
  end if;
  v_scope := public.local_rule_normalize_scope(v_scope);
  if cardinality(v_scope) < 1 then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  v_active := case
    when p_rule ? 'is_active' then coalesce((p_rule->>'is_active')::boolean, true)
    when v_prev.id is not null then v_prev.is_active
    else true
  end;

  if p_rule ? 'value' then
    v_value := public.local_rule_wrap_value(p_rule->'value');
  elsif v_prev.id is not null then
    v_value := v_prev.value;
  else
    v_value := null;
  end if;

  if v_template is not null then
    select t.sport, t.value_schema into v_tsport, v_schema
    from public.local_rule_templates t
    where t.id = v_template;
    if not found or v_tsport <> v_sport then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
    if not public.local_rule_value_ok(v_schema, v_value) then
      raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
    end if;
  else
    v_value := null;
  end if;

  if v_related is not null and not exists (
    select 1 from public.rule_articles a where a.id = v_related
  ) then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;

  if v_prev.id is not null then
    if v_prev.title is not distinct from v_title
      and v_prev.body is not distinct from v_body
      and v_prev.value is not distinct from v_value
      and v_prev.scope is not distinct from v_scope
      and v_prev.related_article_id is not distinct from v_related
      and v_prev.is_active is not distinct from v_active
      and v_prev.template_id is not distinct from v_template
    then
      return jsonb_build_object('rule_id', v_prev.id, 'version', v_prev.version);
    end if;
    v_version := v_prev.version + 1;
    update public.local_rules
    set
      template_id = v_template,
      title = v_title,
      body = v_body,
      value = v_value,
      scope = v_scope,
      related_article_id = v_related,
      is_active = v_active,
      version = v_version,
      updated_by = v_uid,
      updated_at = v_now
    where id = v_id;
  else
    v_version := 1;
    insert into public.local_rules (
      club_id, template_id, title, body, value, scope,
      related_article_id, is_active, version, updated_by, updated_at
    ) values (
      p_club, v_template, v_title, v_body, v_value, v_scope,
      v_related, v_active, v_version, v_uid, v_now
    ) returning id into v_id;
  end if;

  v_snapshot := jsonb_build_object(
    'title', v_title,
    'body', v_body,
    'value', v_value,
    'scope', to_jsonb(v_scope),
    'related_article_id', v_related,
    'is_active', v_active,
    'template_id', v_template
  );

  insert into public.local_rule_history (rule_id, version, snapshot, changed_by, changed_at)
  values (v_id, v_version, v_snapshot, v_uid, v_now);

  insert into public.local_rule_acks (club_id, user_id, acked_version_at)
  values (p_club, v_uid, v_now)
  on conflict (club_id, user_id) do update
    set acked_version_at = excluded.acked_version_at;

  perform public.enqueue_club_notification(
    p_club,
    'rules.changed',
    'push.rules.changed.title',
    'push.rules.changed.body',
    jsonb_build_object('title', v_title, 'rule_id', v_id, 'version', v_version),
    '/rules/local/history?ruleId=' || v_id::text,
    'rules.changed:' || p_club::text || ':' || v_id::text || ':' || v_version::text
  );

  return jsonb_build_object('rule_id', v_id, 'version', v_version);
end;
$$;

create or replace function public.ack_local_rules(p_club uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_now timestamptz := public.app_now();
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if p_club is null then
    raise exception 'VALIDATION_FAILED' using errcode = 'P0001';
  end if;
  if not public.is_club_member(p_club) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  insert into public.local_rule_acks (club_id, user_id, acked_version_at)
  values (p_club, v_uid, v_now)
  on conflict (club_id, user_id) do update
    set acked_version_at = excluded.acked_version_at;

  return jsonb_build_object('acked_version_at', v_now);
end;
$$;

revoke all on function public.local_rule_normalize_scope(text[]) from public, anon, authenticated;
revoke all on function public.local_rule_value_ok(jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.local_rule_wrap_value(jsonb) from public, anon, authenticated;
revoke all on function public.upsert_local_rule(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.ack_local_rules(uuid) from public, anon, authenticated;

grant execute on function public.upsert_local_rule(uuid, jsonb) to authenticated;
grant execute on function public.ack_local_rules(uuid) to authenticated;

-- T-094: 파일럿 클럽 시드 (staging 전용) — 04_DATA_MODEL §13, 09_PILOT_PLAYBOOK −2주
--
-- 실 Owner 이메일·회칙 원문·연락처·실명 명단은 저장소에 넣지 않는다.
-- 적용 전에 app.pilot_seed_allow / app.pilot_seed_config 를 세션에 설정한다.
-- 권장: scripts/pilot-seed/apply.sh (환경 가드 + 변수 주입).
--
-- 필수 세션 설정:
--   set local app.pilot_seed_allow = 'staging';
--   set local app.pilot_seed_config = '{ ... }';  -- 아래 스키마
--
-- config JSON 스키마 (이름만; 값은 운영자가 로컬/시크릿에서 주입):
-- {
--   "clubs": [
--     {
--       "slug": "pilot-wishcity-goodshot",          -- 멱등 키 (3~40, [a-z0-9-])
--       "name": "위시티 자이 굿샷",
--       "sport": "golf",
--       "region": "경기 의정부",
--       "owner_email": ":owner_email_golf",         -- auth.users.email (이미 가입된 계정)
--       "intro": "[초안] 소개는 챔피언이 확정",
--       "theme_color": "#1e7a4c",
--       "setup": { "operation_mode": "invite", "readonly_share": "none", "template": "event_first" },
--       "settings": {
--         "join_mode": "approval",
--         "require_real_name": true,
--         "invite_policy": "admins_only",
--         "team_making_policy": "admins_only",
--         "visibility": "private",
--         "operation_mode": "invite",
--         "require_bylaw_consent": false
--       },
--       "local_rules": [
--         {
--           "template_code": "mulligan",
--           "title": "멀리건 허용 횟수",
--           "body": "[초안] 챔피언 확정 전 플레이스홀더",
--           "value": 1,
--           "scope": ["screen"]
--         }
--       ],
--       "bylaw_articles": [
--         {
--           "number": "1",
--           "title": "총칙",
--           "chapter": "총칙",
--           "body": "[초안] :bylaw_text_golf — 운영자가 회칙 원문을 붙여 넣으세요"
--         }
--       ]
--     }
--   ]
-- }

do $pilot$
declare
  v_allow text := current_setting('app.pilot_seed_allow', true);
  v_cfg_raw text := current_setting('app.pilot_seed_config', true);
  v_cfg jsonb;
  v_club jsonb;
  v_slug text;
  v_name text;
  v_sport text;
  v_region text;
  v_owner_email text;
  v_owner uuid;
  v_club_id uuid;
  v_intro text;
  v_theme text;
  v_setup jsonb;
  v_settings jsonb;
  v_rule jsonb;
  v_template_id uuid;
  v_rule_id uuid;
  v_scope text[];
  v_value jsonb;
  v_articles jsonb;
  v_existing_owner uuid;
  v_template text;
begin
  if v_allow is distinct from 'staging' then
    raise exception
      'REFUSED: pilot_clubs.sql is staging-only. Confirm target is clubuptree-stg (or local CI), then SET app.pilot_seed_allow = ''staging''. Never apply to production (clubuptree-prd).'
      using errcode = 'P0001';
  end if;

  if v_cfg_raw is null or btrim(v_cfg_raw) = '' then
    raise exception
      'REFUSED: set app.pilot_seed_config to jsonb (see supabase/seed/pilot_clubs.sql header). Real emails/bylaws stay out of git — inject at apply time.'
      using errcode = 'P0001';
  end if;

  begin
    v_cfg := v_cfg_raw::jsonb;
  exception
    when others then
      raise exception 'VALIDATION_FAILED: app.pilot_seed_config must be valid jsonb' using errcode = 'P0001';
  end;

  if v_cfg->'clubs' is null or jsonb_typeof(v_cfg->'clubs') <> 'array' or jsonb_array_length(v_cfg->'clubs') < 1 then
    raise exception 'VALIDATION_FAILED: config.clubs must be a non-empty array' using errcode = 'P0001';
  end if;

  for v_club in select value from jsonb_array_elements(v_cfg->'clubs')
  loop
    v_slug := nullif(btrim(coalesce(v_club->>'slug', '')), '');
    v_name := nullif(btrim(coalesce(v_club->>'name', '')), '');
    v_sport := nullif(btrim(coalesce(v_club->>'sport', '')), '');
    v_region := nullif(btrim(coalesce(v_club->>'region', '')), '');
    v_owner_email := lower(nullif(btrim(coalesce(v_club->>'owner_email', '')), ''));
    v_intro := nullif(btrim(coalesce(v_club->>'intro', '')), '');
    v_theme := coalesce(nullif(btrim(coalesce(v_club->>'theme_color', '')), ''), '#2E7D32');
    v_setup := coalesce(v_club->'setup', '{}'::jsonb);
    v_settings := coalesce(v_club->'settings', '{}'::jsonb);
    v_template := coalesce(nullif(btrim(coalesce(v_setup->>'template', '')), ''), 'event_first');

    if v_slug is null or v_slug !~ '^[a-z0-9-]{3,40}$' then
      raise exception 'VALIDATION_FAILED: club.slug required (^[a-z0-9-]{3,40}$)' using errcode = 'P0001';
    end if;
    if v_name is null or char_length(v_name) < 2 or char_length(v_name) > 30 then
      raise exception 'VALIDATION_FAILED: club.name length 2..30' using errcode = 'P0001';
    end if;
    if v_sport is null or v_sport not in ('golf', 'jokgu', 'badminton') then
      raise exception 'VALIDATION_FAILED: club.sport' using errcode = 'P0001';
    end if;
    if v_owner_email is null or position('@' in v_owner_email) < 2 then
      raise exception
        'VALIDATION_FAILED: club.owner_email required (placeholder :owner_email_* — real address injected by apply.sh, never committed)'
        using errcode = 'P0001';
    end if;
    -- 커밋된 예시/플레이스홀더 문자열이 그대로 들어오면 거절 (실값 주입 강제)
    if v_owner_email like '%:owner_email%' or v_owner_email like '%example.%' or v_owner_email like '%placeholder%' then
      if current_setting('app.pilot_seed_allow_placeholders', true) is distinct from 'on' then
        raise exception
          'VALIDATION_FAILED: owner_email still looks like a placeholder. Put the real staging Owner email in pilot.env (not in git) or set app.pilot_seed_allow_placeholders=on for CI only.'
          using errcode = 'P0001';
      end if;
    end if;

    select u.id into v_owner
    from auth.users u
    where lower(u.email) = v_owner_email
    limit 1;

    if v_owner is null then
      raise exception
        'NOT_FOUND: no auth.users row for owner_email (name only in logs). Champion must sign in on staging once before seed. slug=%',
        v_slug
        using errcode = 'P0001';
    end if;

    if not exists (select 1 from public.profiles p where p.id = v_owner) then
      insert into public.profiles (id, nickname)
      values (
        v_owner,
        left(coalesce(split_part(v_owner_email, '@', 1), 'owner'), 20)
      )
      on conflict (id) do nothing;
    end if;

    select s.club_id into v_club_id
    from public.club_settings s
    where s.public_slug = v_slug;

    if v_club_id is null then
      -- create_club 는 auth.uid() = Owner
      execute 'set local role authenticated';
      perform set_config('request.jwt.claim.sub', v_owner::text, true);
      perform set_config('request.jwt.claim.role', 'authenticated', true);

      v_club_id := public.create_club(
        v_name,
        v_sport::public.sport_code,
        v_region,
        'KR',
        v_template,
        v_setup
      );

      execute 'reset role';
      perform set_config('request.jwt.claim.sub', '', true);
      perform set_config('request.jwt.claim.role', '', true);

      update public.club_settings
      set public_slug = v_slug
      where club_id = v_club_id;
    end if;

    -- 소개·테마 (실문구는 config에서; 기본은 초안 플레이스홀더)
    update public.clubs
    set
      intro = coalesce(v_intro, intro),
      theme_color = v_theme,
      region = coalesce(v_region, region),
      name = v_name,
      updated_at = now()
    where id = v_club_id;

    -- Owner 보장 (멱등): 이미 클럽이 있으면 지정 이메일을 owner로
    select m.user_id into v_existing_owner
    from public.club_members m
    where m.club_id = v_club_id and m.status = 'active' and m.role = 'owner'
    limit 1;

    insert into public.club_members (club_id, user_id, role, status)
    values (v_club_id, v_owner, 'owner', 'active')
    on conflict (club_id, user_id) do update
      set role = 'owner', status = 'active', left_at = null;

    if v_existing_owner is not null and v_existing_owner is distinct from v_owner then
      update public.club_members
      set role = 'admin'
      where club_id = v_club_id and user_id = v_existing_owner and status = 'active';
    end if;

    -- 설정 패치 (Owner JWT)
    if v_settings <> '{}'::jsonb then
      execute 'set local role authenticated';
      perform set_config('request.jwt.claim.sub', v_owner::text, true);
      perform set_config('request.jwt.claim.role', 'authenticated', true);

      perform public.update_club_settings(
        v_club_id,
        v_settings || jsonb_build_object('public_slug', v_slug)
      );

      execute 'reset role';
      perform set_config('request.jwt.claim.sub', '', true);
      perform set_config('request.jwt.claim.role', '', true);
    end if;

    -- 로컬 규칙 초안 (템플릿 코드 기준 멱등; 알림 없이 직접 upsert)
    if v_club ? 'local_rules' and jsonb_typeof(v_club->'local_rules') = 'array' then
      for v_rule in select value from jsonb_array_elements(v_club->'local_rules')
      loop
        select t.id into v_template_id
        from public.local_rule_templates t
        where t.code = v_rule->>'template_code'
          and t.sport = v_sport::public.sport_code
        limit 1;

        if v_template_id is null then
          raise exception 'VALIDATION_FAILED: unknown local_rules.template_code=% for sport=%',
            v_rule->>'template_code', v_sport
            using errcode = 'P0001';
        end if;

        if v_rule ? 'scope' and jsonb_typeof(v_rule->'scope') = 'array' then
          select coalesce(array_agg(x), array['all']::text[]) into v_scope
          from jsonb_array_elements_text(v_rule->'scope') as x;
        else
          v_scope := array['all']::text[];
        end if;

        if v_rule ? 'value' then
          v_value := jsonb_build_object('value', v_rule->'value');
        else
          v_value := null;
        end if;

        select r.id into v_rule_id
        from public.local_rules r
        where r.club_id = v_club_id and r.template_id = v_template_id
        limit 1;

        if v_rule_id is null then
          insert into public.local_rules (
            club_id, template_id, title, body, value, scope,
            is_active, version, updated_by, updated_at
          ) values (
            v_club_id,
            v_template_id,
            left(coalesce(nullif(btrim(v_rule->>'title'), ''), v_rule->>'template_code'), 80),
            left(coalesce(nullif(btrim(v_rule->>'body'), ''), '[초안] 플레이스홀더'), 4000),
            v_value,
            v_scope,
            true,
            1,
            v_owner,
            now()
          );
        else
          update public.local_rules
          set
            title = left(coalesce(nullif(btrim(v_rule->>'title'), ''), title), 80),
            body = left(coalesce(nullif(btrim(v_rule->>'body'), ''), body), 4000),
            value = coalesce(v_value, value),
            scope = v_scope,
            updated_by = v_owner,
            updated_at = now()
          where id = v_rule_id;
        end if;
      end loop;
    end if;

    -- 회칙 초안 (draft만; 원문은 config의 bylaw_articles — git에는 플레이스홀더)
    v_articles := v_club->'bylaw_articles';
    if v_articles is not null and jsonb_typeof(v_articles) = 'array' and jsonb_array_length(v_articles) >= 1 then
      execute 'set local role authenticated';
      perform set_config('request.jwt.claim.sub', v_owner::text, true);
      perform set_config('request.jwt.claim.role', 'authenticated', true);

      perform public.save_bylaw_draft(
        v_club_id,
        v_articles,
        'T-094 pilot draft placeholder — replace with champion bylaws'
      );

      execute 'reset role';
      perform set_config('request.jwt.claim.sub', '', true);
      perform set_config('request.jwt.claim.role', '', true);
    end if;

    insert into public.audit_logs (club_id, actor_id, action, target, after)
    values (
      v_club_id,
      v_owner,
      'pilot.seed.apply',
      v_slug,
      jsonb_build_object('slug', v_slug, 'sport', v_sport, 'idempotent', true)
    );
  end loop;
end;
$pilot$;

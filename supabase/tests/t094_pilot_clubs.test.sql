-- T-094: 파일럿 시드 가드·멱등 (supabase/seed/pilot_clubs.sql)
-- CI는 scripts/pilot-seed/check-idempotent.sh 로 동일 시나리오를 한 번 더 검증한다.
begin;
create extension if not exists pgtap with schema extensions;

select plan(7);

select throws_ok(
  $$
  do $pilot$
  begin
    if current_setting('app.pilot_seed_allow', true) is distinct from 'staging' then
      raise exception
        'REFUSED: pilot_clubs.sql is staging-only. Confirm target is clubuptree-stg (or local CI), then SET app.pilot_seed_allow = ''staging''. Never apply to production (clubuptree-prd).'
        using errcode = 'P0001';
    end if;
  end;
  $pilot$;
  $$,
  'P0001',
  'REFUSED: pilot_clubs.sql is staging-only. Confirm target is clubuptree-stg (or local CI), then SET app.pilot_seed_allow = ''staging''. Never apply to production (clubuptree-prd).',
  'app.pilot_seed_allow 없으면 staging 전용 거절'
);

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
) values
  (
    'f094a001-0000-4000-8000-0000000000a1',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated',
    'pilot-pgtap-golf@clubuptree.test',
    crypt('pw', gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb, now(), now(), '', '', '', ''
  ),
  (
    'f094a002-0000-4000-8000-0000000000a2',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated',
    'pilot-pgtap-jokgu@clubuptree.test',
    crypt('pw', gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb, now(), now(), '', '', '', ''
  );

insert into public.profiles (id, nickname) values
  ('f094a001-0000-4000-8000-0000000000a1', 'pgtap골프'),
  ('f094a002-0000-4000-8000-0000000000a2', 'pgtap족구');

select set_config('app.pilot_seed_allow', 'staging', true);
select set_config(
  'app.pilot_seed_config',
  $cfg${
    "clubs": [
      {
        "slug": "pilot-pgtap-goodshot",
        "name": "위시티 자이 굿샷",
        "sport": "golf",
        "region": "경기 의정부",
        "owner_email": "pilot-pgtap-golf@clubuptree.test",
        "intro": "[초안] pgtap",
        "setup": { "operation_mode": "invite", "template": "event_first" },
        "settings": {
          "join_mode": "approval",
          "require_real_name": true,
          "invite_policy": "admins_only",
          "team_making_policy": "admins_only",
          "visibility": "private",
          "operation_mode": "invite"
        },
        "local_rules": [
          {
            "template_code": "mulligan",
            "title": "멀리건 허용 횟수",
            "body": "[초안] pgtap",
            "value": 1,
            "scope": ["screen"]
          }
        ],
        "bylaw_articles": [
          {
            "number": "1",
            "title": "총칙",
            "chapter": "총칙",
            "body": "[초안] :bylaw_text_golf pgtap placeholder"
          }
        ]
      },
      {
        "slug": "pilot-pgtap-jokgu",
        "name": "위시티 족구 동호회",
        "sport": "jokgu",
        "region": "경기 의정부",
        "owner_email": "pilot-pgtap-jokgu@clubuptree.test",
        "intro": "[초안] pgtap",
        "setup": { "operation_mode": "invite", "template": "event_first" },
        "settings": {
          "join_mode": "auto",
          "team_making_policy": "admins_and_facilitators",
          "visibility": "private",
          "jokgu_players": 4,
          "jokgu_sets_to_win": 2,
          "jokgu_points_per_set": 15
        },
        "local_rules": [
          {
            "template_code": "jokgu_set_points",
            "title": "세트 점수",
            "body": "[초안] pgtap",
            "value": 15,
            "scope": ["all"]
          }
        ],
        "bylaw_articles": [
          {
            "number": "1",
            "title": "총칙",
            "chapter": "총칙",
            "body": "[초안] :bylaw_text_jokgu pgtap placeholder"
          }
        ]
      }
    ]
  }$cfg$,
  true
);

\ir ../seed/pilot_clubs.sql

select is(
  (select count(*)::int from public.club_settings
    where public_slug in ('pilot-pgtap-goodshot', 'pilot-pgtap-jokgu')),
  2,
  '1회차: 파일럿 클럽 2개'
);

select is(
  (select m.role::text from public.club_members m
    join public.club_settings s on s.club_id = m.club_id
    where s.public_slug = 'pilot-pgtap-goodshot'
      and m.user_id = 'f094a001-0000-4000-8000-0000000000a1'),
  'owner',
  '골프 Owner 지정'
);

select is(
  (select count(*)::int from public.local_rules r
    join public.club_settings s on s.club_id = r.club_id
    where s.public_slug = 'pilot-pgtap-goodshot'),
  1,
  '골프 로컬 규칙 초안'
);

select is(
  (select count(*)::int from public.bylaw_versions v
    join public.club_settings s on s.club_id = v.club_id
    where s.public_slug = 'pilot-pgtap-jokgu' and v.status = 'draft'),
  1,
  '족구 회칙 draft'
);

\ir ../seed/pilot_clubs.sql

select is(
  (select count(*)::int from public.club_settings
    where public_slug in ('pilot-pgtap-goodshot', 'pilot-pgtap-jokgu')),
  2,
  '2회차 멱등: 클럽 수 유지'
);

select is(
  (select count(*)::int from public.local_rules r
    join public.club_settings s on s.club_id = r.club_id
    where s.public_slug in ('pilot-pgtap-goodshot', 'pilot-pgtap-jokgu')),
  2,
  '2회차 멱등: 로컬 규칙 수 유지'
);

delete from public.clubs c
where c.id in (
  select s.club_id from public.club_settings s
  where s.public_slug in ('pilot-pgtap-goodshot', 'pilot-pgtap-jokgu')
);
delete from auth.users
where id in (
  'f094a001-0000-4000-8000-0000000000a1',
  'f094a002-0000-4000-8000-0000000000a2'
);

select * from finish();
rollback;

-- T-094: 파일럿 시드 staging 가드 계약 (메시지·errcode 고정)
-- 시드 파일 적용·멱등은 CI `scripts/pilot-seed/check-idempotent.sh` 가 검증한다.
-- supabase test db / pg_prove 는 tests/ 만 마운트하므로 \ir ../seed 를 쓰지 않는다.
begin;
create extension if not exists pgtap with schema extensions;

select plan(2);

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

select throws_ok(
  $$
  select set_config('app.pilot_seed_allow', 'staging', true);
  select set_config('app.pilot_seed_config', '', true);
  do $pilot$
  declare
    v_allow text := current_setting('app.pilot_seed_allow', true);
    v_cfg_raw text := current_setting('app.pilot_seed_config', true);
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
  end;
  $pilot$;
  $$,
  'P0001',
  'REFUSED: set app.pilot_seed_config to jsonb (see supabase/seed/pilot_clubs.sql header). Real emails/bylaws stay out of git — inject at apply time.',
  'allow만 있고 config 비면 거절'
);

select * from finish();
rollback;

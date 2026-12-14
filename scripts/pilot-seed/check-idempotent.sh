#!/usr/bin/env bash
# T-094: pilot_clubs.sql 문법·가드·멱등 검증. 전제: `supabase start` (CI supabase-pgtap 잡).
#   bash scripts/pilot-seed/check-idempotent.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

eval "$(supabase status -o env 2>/dev/null | grep -E '^DB_URL=')"
: "${DB_URL:?supabase status에서 DB_URL을 못 읽었어요}"

GOLF_EMAIL="pilot-golf-owner@clubuptree.test"
JOKGU_EMAIL="pilot-jokgu-owner@clubuptree.test"
GOLF_UID="f0940001-0000-4000-8000-000000000001"
JOKGU_UID="f0940002-0000-4000-8000-000000000002"

expect() {
  if [[ "$2" != "$3" ]]; then
    echo "::error::$1: 기대 '$3', 실제 '$2'" >&2
    exit 1
  fi
  echo "ok - $1: $2"
}

echo "── 가드: allow 없으면 거절 ──"
set +e
GUARD_OUT="$(psql "$DB_URL" -v ON_ERROR_STOP=1 -qtA <<'SQL' 2>&1
begin;
select set_config('app.pilot_seed_config', '{"clubs":[]}', true);
\i supabase/seed/pilot_clubs.sql
commit;
SQL
)"
GUARD_EC=$?
set -e
if [[ "$GUARD_EC" -eq 0 ]]; then
  echo "::error::가드가 동작하지 않았어요 (allow 없이 성공하면 안 됨)" >&2
  echo "$GUARD_OUT" >&2
  exit 1
fi
echo "ok - staging allow 없이 거절"

echo "── 픽스처 Owner 계정 ──"
psql "$DB_URL" -v ON_ERROR_STOP=1 -q <<SQL
insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
) values
  (
    '${GOLF_UID}', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
    '${GOLF_EMAIL}', crypt('pilot-ci-only', gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb, '{"name":"pilot-golf"}'::jsonb,
    now(), now(), '', '', '', ''
  ),
  (
    '${JOKGU_UID}', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
    '${JOKGU_EMAIL}', crypt('pilot-ci-only', gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb, '{"name":"pilot-jokgu"}'::jsonb,
    now(), now(), '', '', '', ''
  )
on conflict (id) do update set email = excluded.email;

insert into public.profiles (id, nickname) values
  ('${GOLF_UID}', '파일럿골프'),
  ('${JOKGU_UID}', '파일럿족구')
on conflict (id) do nothing;
SQL

export DATABASE_URL="$DB_URL"
export ALLOW_LOCAL_PILOT_SEED=1
export SUPABASE_PROJECT_REF=clubuptree-stg-ci
export PILOT_OWNER_EMAIL_GOLF="$GOLF_EMAIL"
export PILOT_OWNER_EMAIL_JOKGU="$JOKGU_EMAIL"
export PILOT_CONFIG_FILE="$ROOT/scripts/pilot-seed/config.example.json"

# 이전 잔여 정리
ALLOW_LOCAL_PILOT_SEED=1 bash scripts/pilot-seed/cleanup.sh >/dev/null

echo "── 1회차 적용 ──"
bash scripts/pilot-seed/apply.sh

COUNT1="$(psql "$DB_URL" -qtAc "select count(*) from public.club_settings
  where public_slug in ('pilot-wishcity-goodshot','pilot-wishcity-jokgu')")"
expect "1회차 클럽 수" "$COUNT1" "2"

RULES1="$(psql "$DB_URL" -qtAc "select count(*) from public.local_rules r
  join public.club_settings s on s.club_id = r.club_id
  where s.public_slug in ('pilot-wishcity-goodshot','pilot-wishcity-jokgu')")"
BYLAWS1="$(psql "$DB_URL" -qtAc "select count(*) from public.bylaw_versions v
  join public.club_settings s on s.club_id = v.club_id
  where s.public_slug in ('pilot-wishcity-goodshot','pilot-wishcity-jokgu')
    and v.status = 'draft'")"

echo "── 2회차 적용 (멱등) ──"
bash scripts/pilot-seed/apply.sh

COUNT2="$(psql "$DB_URL" -qtAc "select count(*) from public.club_settings
  where public_slug in ('pilot-wishcity-goodshot','pilot-wishcity-jokgu')")"
expect "2회차 클럽 수" "$COUNT2" "2"

RULES2="$(psql "$DB_URL" -qtAc "select count(*) from public.local_rules r
  join public.club_settings s on s.club_id = r.club_id
  where s.public_slug in ('pilot-wishcity-goodshot','pilot-wishcity-jokgu')")"
expect "로컬 규칙 수 불변" "$RULES2" "$RULES1"

BYLAWS2="$(psql "$DB_URL" -qtAc "select count(*) from public.bylaw_versions v
  join public.club_settings s on s.club_id = v.club_id
  where s.public_slug in ('pilot-wishcity-goodshot','pilot-wishcity-jokgu')
    and v.status = 'draft'")"
expect "회칙 draft 수 불변" "$BYLAWS2" "$BYLAWS1"

OWNERS="$(psql "$DB_URL" -qtAc "
  select count(*) from public.club_members m
  join public.club_settings s on s.club_id = m.club_id
  where s.public_slug = 'pilot-wishcity-goodshot'
    and m.user_id = '${GOLF_UID}' and m.role = 'owner' and m.status = 'active'")"
expect "골프 Owner" "$OWNERS" "1"

OWNERS2="$(psql "$DB_URL" -qtAc "
  select count(*) from public.club_members m
  join public.club_settings s on s.club_id = m.club_id
  where s.public_slug = 'pilot-wishcity-jokgu'
    and m.user_id = '${JOKGU_UID}' and m.role = 'owner' and m.status = 'active'")"
expect "족구 Owner" "$OWNERS2" "1"

# 정리 (다른 테스트에 영향 최소화)
ALLOW_LOCAL_PILOT_SEED=1 bash scripts/pilot-seed/cleanup.sh >/dev/null
psql "$DB_URL" -q -c "delete from auth.users where id in ('${GOLF_UID}','${JOKGU_UID}');" || true

echo "ok — T-094 pilot seed guard + idempotency"

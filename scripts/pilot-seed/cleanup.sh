#!/usr/bin/env bash
# T-094: 파일럿 시드 클럽 정리 (staging/local 전용). public_slug 기준 삭제.
#   ALLOW_LOCAL_PILOT_SEED=1 DATABASE_URL=... bash scripts/pilot-seed/cleanup.sh
# production 거절. cascade로 클럽 하위 행이 함께 지워지므로 staging 리허설 DB에서만.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

ENV_FILE="${PILOT_ENV_FILE:-$ROOT/scripts/pilot-seed/pilot.env}"
if [[ -f "$ENV_FILE" ]]; then
  while IFS= read -r line || [[ -n "$line" ]]; do
    [[ -z "$line" || "$line" =~ ^[[:space:]]*# ]] && continue
    if [[ "$line" =~ ^([A-Za-z_][A-Za-z0-9_]*)=(.*)$ ]]; then
      export "${BASH_REMATCH[1]}=${BASH_REMATCH[2]}"
    fi
  done < "$ENV_FILE"
fi

: "${DATABASE_URL:=${DB_URL:-}}"
if [[ -z "${DATABASE_URL}" ]] && command -v supabase >/dev/null 2>&1; then
  eval "$(supabase status -o env 2>/dev/null | grep -E '^DB_URL=' || true)"
  DATABASE_URL="${DB_URL:-}"
fi
: "${DATABASE_URL:?DATABASE_URL required}"

REF="${SUPABASE_PROJECT_REF:-}"
if [[ "${REF}" == *prd* || "${REF}" == *prod* || "${REF}" == "clubuptree-prd" ]]; then
  echo "REFUSED: production cleanup via this script is blocked." >&2
  exit 1
fi
if [[ "${ALLOW_LOCAL_PILOT_SEED:-}" != "1" ]]; then
  if [[ -z "$REF" || ( "$REF" != *stg* && "$REF" != *staging* ) ]]; then
    echo "REFUSED: set SUPABASE_PROJECT_REF to staging or ALLOW_LOCAL_PILOT_SEED=1" >&2
    exit 1
  fi
fi

SLUGS="${PILOT_CLEANUP_SLUGS:-pilot-wishcity-goodshot,pilot-wishcity-jokgu}"

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q \
  -c "delete from public.clubs c
      where c.id in (
        select s.club_id from public.club_settings s
        where s.public_slug = any (string_to_array('${SLUGS}', ','))
      );"

echo "ok — pilot clubs with slugs [${SLUGS}] removed (if present)."

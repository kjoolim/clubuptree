#!/usr/bin/env bash
# TC-GV-10: 가져오기를 두 번 돌리면 두 번째는 0건 (REST·SQL 모드 둘 다). 전제: `supabase start`가 떠 있음.
#   bash scripts/golf-venues/check-idempotent.sh
set -euo pipefail

cd "$(dirname "$0")/../.."
eval "$(supabase status -o env 2>/dev/null | grep -E '^(API_URL|SERVICE_ROLE_KEY|SECRET_KEY|DB_URL)=')"
SERVICE_ROLE_KEY="${SERVICE_ROLE_KEY:-${SECRET_KEY:-}}"
: "${API_URL:?supabase status에서 API_URL을 못 읽었어요}"

csv=scripts/golf-venues/fixtures/sample.csv
run_rest() {
  SUPABASE_URL="$API_URL" SUPABASE_SERVICE_ROLE_KEY="$SERVICE_ROLE_KEY" \
    node scripts/golf-venues/import-mcst.ts "$csv"
}
run_sql() {
  node scripts/golf-venues/import-mcst.ts "$csv" --sql \
    | psql "$DB_URL" -v ON_ERROR_STOP=1 -qtA -F ' '
}
expect() {
  if [ "$2" != "$3" ]; then
    echo "::error::$1: 기대 '$3', 실제 '$2'"
    exit 1
  fi
  echo "ok - $1: $2"
}

psql "$DB_URL" -qc "delete from public.golf_venues where source = 'mcst'"
# REST 요약 JSON에 CSV 합치기 통계(csvBodyRows·skippedEmptyName·mergedSameVenue)가 포함된다
expect "REST 1회차" "$(run_rest)" '{"csvBodyRows":5,"skippedEmptyName":0,"mergedSameVenue":1,"rows":4,"inserted":4,"updated":0,"unchanged":0,"dryRun":false}'
expect "REST 2회차" "$(run_rest)" '{"csvBodyRows":5,"skippedEmptyName":0,"mergedSameVenue":1,"rows":4,"inserted":0,"updated":0,"unchanged":4,"dryRun":false}'
psql "$DB_URL" -qc "update public.golf_venues set holes_total = 9 where source = 'mcst' and name = '하늘레이크CC'"
expect "REST 홀 수 바뀜" "$(run_rest)" '{"csvBodyRows":5,"skippedEmptyName":0,"mergedSameVenue":1,"rows":4,"inserted":0,"updated":1,"unchanged":3,"dryRun":false}'
expect "SQL 2회차(이미 들어감)" "$(run_sql)" '0 0 4'
psql "$DB_URL" -qc "delete from public.golf_venues where source = 'mcst'"
expect "SQL 1회차" "$(run_sql)" '4 0 0'
expect "SQL 2회차" "$(run_sql)" '0 0 4'
expect "중복 0" "$(psql "$DB_URL" -qtAc "select count(*) - count(distinct source_key) from public.golf_venues where source = 'mcst'")" '0'
psql "$DB_URL" -qc "delete from public.golf_venues where source = 'mcst'"

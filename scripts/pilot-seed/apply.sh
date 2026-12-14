#!/usr/bin/env bash
# T-094: staging에 파일럿 클럽 시드 적용 (멱등).
# 사용:
#   cp scripts/pilot-seed/pilot.env.example scripts/pilot-seed/pilot.env  # 값 채우기(커밋 금지)
#   cp scripts/pilot-seed/config.example.json scripts/pilot-seed/config.json  # 필요 시 수정
#   DATABASE_URL=... bash scripts/pilot-seed/apply.sh
#
# 개인정보·시크릿 값을 인자·로그·git에 남기지 마세요. 변수 이름만 문서화합니다.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

ENV_FILE="${PILOT_ENV_FILE:-$ROOT/scripts/pilot-seed/pilot.env}"
CONFIG_IN="${PILOT_CONFIG_FILE:-$ROOT/scripts/pilot-seed/config.json}"
EXAMPLE_CONFIG="$ROOT/scripts/pilot-seed/config.example.json"
SEED_SQL="$ROOT/supabase/seed/pilot_clubs.sql"

if [[ -f "$ENV_FILE" ]]; then
  # shellcheck disable=SC1090
  set -a
  # 값에 공백·특수문자 있을 수 있어 source 대신 KEY=VALUE 파싱
  while IFS= read -r line || [[ -n "$line" ]]; do
    [[ -z "$line" || "$line" =~ ^[[:space:]]*# ]] && continue
    if [[ "$line" =~ ^([A-Za-z_][A-Za-z0-9_]*)=(.*)$ ]]; then
      export "${BASH_REMATCH[1]}=${BASH_REMATCH[2]}"
    fi
  done < "$ENV_FILE"
  set +a
fi

if [[ ! -f "$CONFIG_IN" ]]; then
  if [[ -f "$EXAMPLE_CONFIG" && "${ALLOW_LOCAL_PILOT_SEED:-}" == "1" ]]; then
    CONFIG_IN="$EXAMPLE_CONFIG"
  else
    echo "config 파일이 없어요: $CONFIG_IN (또는 config.example.json + ALLOW_LOCAL_PILOT_SEED=1)" >&2
    exit 1
  fi
fi

: "${DATABASE_URL:=${DB_URL:-}}"
if [[ -z "${DATABASE_URL}" ]]; then
  if command -v supabase >/dev/null 2>&1; then
    # 로컬 supabase status
    eval "$(supabase status -o env 2>/dev/null | grep -E '^DB_URL=' || true)"
    DATABASE_URL="${DB_URL:-}"
  fi
fi
if [[ -z "${DATABASE_URL}" ]]; then
  echo "DATABASE_URL(또는 DB_URL)이 필요해요." >&2
  exit 1
fi

REF="${SUPABASE_PROJECT_REF:-}"
# production 실수 적용 차단 (이름·ref에 prd 포함)
if [[ "${REF}" == *prd* || "${REF}" == *prod* || "${REF}" == "clubuptree-prd" ]]; then
  echo "REFUSED: production 프로젝트에는 pilot_clubs 시드를 적용하지 않습니다 (SUPABASE_PROJECT_REF=${REF})." >&2
  exit 1
fi

if [[ "${ALLOW_LOCAL_PILOT_SEED:-}" != "1" ]]; then
  if [[ -z "$REF" ]]; then
    echo "REFUSED: SUPABASE_PROJECT_REF 를 clubuptree-stg 로 설정하거나, 로컬 시험만 ALLOW_LOCAL_PILOT_SEED=1 을 쓰세요." >&2
    exit 1
  fi
  if [[ "$REF" != *stg* && "$REF" != *staging* ]]; then
    echo "REFUSED: staging ref가 아니에요 (got name-only check on SUPABASE_PROJECT_REF). 로컬이면 ALLOW_LOCAL_PILOT_SEED=1." >&2
    exit 1
  fi
fi

OWNER_GOLF="${PILOT_OWNER_EMAIL_GOLF:-}"
OWNER_JOKGU="${PILOT_OWNER_EMAIL_JOKGU:-}"
if [[ -z "$OWNER_GOLF" || -z "$OWNER_JOKGU" ]]; then
  echo "PILOT_OWNER_EMAIL_GOLF / PILOT_OWNER_EMAIL_JOKGU 가 필요해요 (pilot.env, 커밋 금지)." >&2
  exit 1
fi

TMP_CFG="$(mktemp)"
TMP_SQL="$(mktemp)"
cleanup() { rm -f "$TMP_CFG" "$TMP_SQL"; }
trap cleanup EXIT

# 플레이스홀더 치환 (실값은 임시 파일에만; 종료 시 삭제)
python3 - "$CONFIG_IN" "$TMP_CFG" "$OWNER_GOLF" "$OWNER_JOKGU" "${PILOT_BYLAW_TEXT_GOLF:-}" "${PILOT_BYLAW_TEXT_JOKGU:-}" <<'PY'
import json, sys
src, dst, eg, ej, bg, bj = sys.argv[1:7]
with open(src, encoding="utf-8") as f:
    raw = f.read()
raw = raw.replace(":owner_email_golf", eg).replace(":owner_email_jokgu", ej)
if bg:
    raw = raw.replace(":bylaw_text_golf", bg)
if bj:
    raw = raw.replace(":bylaw_text_jokgu", bj)
data = json.loads(raw)
with open(dst, "w", encoding="utf-8") as f:
    json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
PY

# JSON을 SQL 리터럴로 (개인정보 포함 가능 → 콘솔에 cat 하지 않음)
python3 - "$TMP_CFG" "$TMP_SQL" "$SEED_SQL" <<'PY'
import json, sys
cfg_path, out_sql, seed_path = sys.argv[1:4]
with open(cfg_path, encoding="utf-8") as f:
    cfg = f.read()
# dollar-quote safely
tag = "pilotcfg"
while tag in cfg:
    tag += "x"
with open(seed_path, encoding="utf-8") as f:
    seed = f.read()
dq = f"${tag}$"
with open(out_sql, "w", encoding="utf-8") as out:
    out.write("begin;\n")
    out.write("select set_config('app.pilot_seed_allow', 'staging', true);\n")
    out.write(f"select set_config('app.pilot_seed_config', {dq}{cfg}{dq}, true);\n")
    out.write(seed)
    out.write("\ncommit;\n")
PY

echo "pilot seed apply: target guard ok, running SQL (no config dump)…"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f "$TMP_SQL"
echo "ok — pilot_clubs seed applied (idempotent)."

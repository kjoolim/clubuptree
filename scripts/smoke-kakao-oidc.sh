#!/usr/bin/env bash
# kakao-oidc authorize 스모크 체크 (deploy-dev 마지막 단계, 03 §5.1)
#   bash scripts/smoke-kakao-oidc.sh https://<project-ref>.supabase.co
# 503 KAKAO_NOT_CONFIGURED면 실패하고 넣어야 할 secret 이름을 안내한다.
# 시험용 redirect_uri는 허용 목록에 없으므로 secrets가 다 있으면 403 FORBIDDEN이 정상이다
# (Edge는 secrets를 먼저 확인하고 그다음 redirect_uri를 본다).
set -euo pipefail

base="${1:?usage: smoke-kakao-oidc.sh <supabase-url>}"
url="${base%/}/functions/v1/kakao-oidc"
body='{"action":"authorize","redirect_uri":"https://smoke.invalid/auth/kakao","state":"smoke-check-0000000000","nonce":"'"$(printf '0%.0s' {1..64})"'"}'
out="$(mktemp)"
trap 'rm -f "$out"' EXIT

# verify_jwt=false라 키 없이도 되지만, 게이트웨이가 apikey를 요구하는 경우를 위해 anon 키가 있으면 붙인다
headers=(-H 'Content-Type: application/json')
if [ -n "${SMOKE_APIKEY:-}" ]; then
  headers+=(-H "apikey: ${SMOKE_APIKEY}" -H "Authorization: Bearer ${SMOKE_APIKEY}")
fi

status=000
for attempt in 1 2 3 4 5; do
  status="$(curl -sS -o "$out" -w '%{http_code}' -X POST "$url" "${headers[@]}" --data "$body" || echo 000)"
  # 배포 직후 잠깐 404·5xx가 날 수 있어 다시 시도한다
  case "$status" in
    200 | 403 | 503) break ;;
  esac
  sleep $((attempt * 4))
done

code="$(sed -n 's/.*"code":"\([A-Z_]*\)".*/\1/p' "$out" | head -n 1)"

if [ "$status" = "503" ] && [ "$code" = "KAKAO_NOT_CONFIGURED" ]; then
  echo "::error title=kakao-oidc KAKAO_NOT_CONFIGURED::카카오 로그인 secrets가 비어 있어요. Supabase Dashboard → Edge Functions → Secrets에 KAKAO_REST_API_KEY, KAKAO_CLIENT_SECRET, KAKAO_REDIRECT_URIS 를 넣으세요."
  echo "값 위치: 카카오 디벨로퍼스 [앱] > [플랫폼 키] > [REST API 키] — REST API 키, 클라이언트 시크릿, 리다이렉트 URI(쉼표로 구분해 KAKAO_REDIRECT_URIS에 그대로)."
  echo "어느 이름이 비었는지는 Supabase 함수 로그의 'kakao-oidc KAKAO_NOT_CONFIGURED missing secrets:' 줄에 있어요."
  exit 1
fi

if [ "$status" = "200" ] || { [ "$status" = "403" ] && [ "$code" = "FORBIDDEN" ]; }; then
  echo "kakao-oidc authorize OK (HTTP $status${code:+ $code}) — KAKAO_* secrets 있음"
  exit 0
fi

echo "::error title=kakao-oidc smoke failed::예상하지 못한 응답 HTTP $status${code:+ $code}. 함수 배포와 Supabase 함수 로그를 확인하세요."
exit 1

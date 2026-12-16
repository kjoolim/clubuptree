#!/usr/bin/env bash
# 화면 대조 캡처 (docs/audits/2026-12-10-conformance-audit.md 3.1)
# 전제: `supabase start`가 떠 있음. 데모 데이터를 넣고 웹앱을 로컬 Supabase로 빌드한 뒤 캡처한다.
# 결과: artifacts/screens/<SCR>.png, artifacts/screens/compare/<SCR>.png + 웹 E2E(e2e-web/*.spec.ts)
# 화면 PR은 바뀐 화면의 compare/<SCR>.png를 커밋한다(리뷰어가 CI 아티팩트에 접근하지 못함).
#
#   bash scripts/screens.sh            # DB 초기화 + 데모 시드 + 빌드 + 캡처
#   SKIP_RESET=1 bash scripts/screens.sh   # 지금 DB에 데모 시드가 이미 있으면
set -euo pipefail

cd "$(dirname "$0")/.."

eval "$(supabase status -o env 2>/dev/null | grep -E '^(API_URL|ANON_KEY|DB_URL)=')"
: "${API_URL:?supabase status에서 API_URL을 못 읽었어요. supabase start를 먼저 하세요}"

if [ "${SKIP_RESET:-0}" != "1" ]; then
  supabase db reset
  psql "$DB_URL" -v ON_ERROR_STOP=1 -q -f supabase/seed/demo.sql > /dev/null
fi

pushd apps/mobile > /dev/null
rm -rf dist-screens
APP_ENV=local \
  EXPO_PUBLIC_SUPABASE_URL="$API_URL" \
  EXPO_PUBLIC_SUPABASE_ANON_KEY="$ANON_KEY" \
  EXPO_PUBLIC_SITE_URL="http://localhost:${SCREENS_PORT:-4173}" \
  EXPO_PUBLIC_WEB_URL="${EXPO_PUBLIC_WEB_URL:-https://og.test}" \
  npx expo export -p web --output-dir dist-screens > /dev/null
# 화면 대조를 먼저 찍고(데모 데이터 그대로), 데이터를 바꾸는 E2E는 그다음에 돌린다.
export SUPABASE_URL="$API_URL" SUPABASE_ANON_KEY="$ANON_KEY"
npx playwright test e2e-web/screens.spec.ts
# T-092 큰 글자(1.3배) 핵심 10화면 캡처·터치 영역
npx playwright test e2e-web/a11y-large-text.spec.ts
npx playwright test e2e-web/login.spec.ts
npx playwright test e2e-web/home-next-event.spec.ts
# T-021c 오프라인 RSVP 큐. home-next-event가 참석으로 바꾼 뒤 불참으로 재응답한다
npx playwright test e2e-web/rsvp-outbox.spec.ts
npx playwright test e2e-web/app-bars.spec.ts
npx playwright test e2e-web/event-detail.spec.ts
# CLU-210: 미응답 명부를 참석으로 바꾸면 골프 조편성 후보에 반영. 전용 클럽
npx playwright test e2e-web/event-detail-rsvp-roster.spec.ts
# CLU-170: 편집·진행자 지정·조편성 스택 복귀 시 상세 재조회 (SCR-102)
npx playwright test e2e-web/event-detail-focus.spec.ts
npx playwright test e2e-web/event-editor.spec.ts
npx playwright test e2e-web/places.spec.ts
npx playwright test e2e-web/terms.spec.ts
npx playwright test e2e-web/jokgu-input.spec.ts
npx playwright test e2e-web/golf-groups.spec.ts
# CLU-186 PR2: 라운드 옵트아웃 → 요약·조편성 제외
npx playwright test e2e-web/meal-item-rsvp.spec.ts
# CLU-186 PR3: 정산 설정 → 확정
npx playwright test e2e-web/meal-settlement.spec.ts
# CLU-186 PR4 수금: 송금했어요 → 입금 확인 → 리마인드 1회
npx playwright test e2e-web/meal-collection.spec.ts
# CLU-186 PR5 영수증 OCR 목
npx playwright test e2e-web/meal-receipt.spec.ts
# CLU-186 PR6: 항목 응답 → 정산 → 송금 → 입금 확인 · OCR 목 · 공유
npx playwright test e2e-web/meal-flow.spec.ts
# CLU-186 정산 보완 PR4 E2E: 골프형·족구형·임박 취소 (prepaid-collection은 golf에 흡수)
npx playwright test e2e-web/settlement-supplement-golf.spec.ts
npx playwright test e2e-web/settlement-supplement-jokgu.spec.ts
npx playwright test e2e-web/settlement-supplement-late-cancel.spec.ts
npx playwright test e2e-web/teams.spec.ts
npx playwright test e2e-web/tournament-results.spec.ts
npx playwright test e2e-web/award-history.spec.ts
npx playwright test e2e-web/rank.spec.ts
npx playwright test e2e-web/golf-input.spec.ts
npx playwright test e2e-web/rsvp-realtime.spec.ts
npx playwright test e2e-web/attendance-qr.spec.ts
# 가짜 카메라(Chromium --use-fake-device-for-media-stream)는 별도 브라우저 기동
npx playwright test e2e-web/attendance-qr-camera.spec.ts
npx playwright test e2e-web/account-email.spec.ts
# 5주 뒤부터 반복 일정을 만들어 "다음 일정"을 바꿀 수 있으니 데이터 의존 E2E 뒤에 둔다
npx playwright test e2e-web/series.spec.ts
npx playwright test e2e-web/series-scope.spec.ts
npx playwright test e2e-web/series-plan.spec.ts
# 데모 장소 솔빛CC에 골프장을 연결하므로 장소·반복 일정 E2E 뒤에 둔다
npx playwright test e2e-web/golf-venues.spec.ts
# 누리레이크GC에 코스를 등록하므로 골프장 고르기 E2E 뒤에 둔다
npx playwright test e2e-web/golf-course-contrib.spec.ts
# 데모 회원 5번이 새 클럽을 만들므로(SCR-101a) 데이터 의존 E2E 뒤에 둔다
npx playwright test e2e-web/club-tab.spec.ts
# T-064 회칙 초안·시행 RPC (SCR-415~417). 캡처·클럽 탭 뒤에 데모 골프 클럽 회칙을 만든다
npx playwright test e2e-web/bylaws.spec.ts
# T-130 배드민턴 종목·급수(SCR-101a·424·614) — 데모 회원 5번이 새 클럽을 더 만든다
npx playwright test e2e-web/t130-badminton-captures.spec.ts
# T-133 배드민턴 게임판(SCR-610·612)
npx playwright test e2e-web/t133-session-board.spec.ts
# T-134 코트 게임(SCR-611)
npx playwright test e2e-web/t134-court.spec.ts
# T-137 오늘 기록·bm_doubles 랭킹(SCR-610 닫힘 · SCR-301)
npx playwright test e2e-web/t137-session-rating.spec.ts
# T-138 FLOW-21 체크인8·매칭2·코트·수정 권한 (session-dispatch Edge)
npx playwright test e2e-web/t138-flow21.spec.ts
# 데모 회원 5번이 새 클럽을 만들어 이름·종목을 바꾼다(SCR-424a)
npx playwright test e2e-web/club-info.spec.ts
# SCR-005a 앱 시작 시 클럽 선택(2개 이상). 캡처 후 클럽만 고르고 데이터는 안 바꿈
npx playwright test e2e-web/club-switch-entry.spec.ts
# T-015a 활성 클럽 KeyValueStore 복원(새로고침). 클럽 전환만 하고 데이터를 바꾸지 않는다
npx playwright test e2e-web/active-club.spec.ts
# T-014a/T-017a 가입 승인·회원 상세(시드 대기 회원 13·14를 바꾸므로 데이터 의존 E2E 뒤)
npx playwright test e2e-web/member-manage.spec.ts
# 명부 계정 연결 링크(SCR-431·432). 클립보드만 쓰고 데모 회원을 병합하지 않는다
npx playwright test e2e-web/roster-claim.spec.ts
# FR-A21 명부 출석 → 골프 조편성. 전용 클럽을 만들므로 데모 명부(roster-claim) 뒤에 둔다
npx playwright test e2e-web/attendance-roster.spec.ts
# T-013 초대 만료·재가입 불가(SCR-011). 로그인 불필요
npx playwright test e2e-web/invite-blocked.spec.ts
# T-095 E2E 핵심 흐름 (FLOW-01·02·04·05·10·16 / TC-E2E-01~05·09). 전용 클럽·업로드로 시간이 늘어남
npx playwright test e2e-web/t095-core-flows.spec.ts
# 데모 사용자의 서버 세션을 모두 끊으므로 맨 마지막
npx playwright test e2e-web/me-logout.spec.ts
popd > /dev/null

echo "캡처: artifacts/screens/  합성본: artifacts/screens/compare/"

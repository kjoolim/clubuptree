# AGENTS.md — ClubUpTree 작업 규칙

Cursor(구현)와 Codex(테스트)가 이 저장소에서 일할 때 따르는 공통 규칙이다. 충돌하면 이 파일 → `.cursor/rules/*.mdc` → 개별 티켓 순으로 우선한다.

## 0. 먼저 읽을 것
| 작업 | 읽을 문서 |
|---|---|
| 무엇을 만드는가 | `docs/01_PRD.md` (요구사항 ID `FR-xxx`) |
| 어떤 화면·흐름인가 | `docs/02_IA_USER_FLOWS.md` (화면 ID `SCR-xxx`, 흐름 `FLOW-xx`, 웹 `WEB-xx`) |
| 어떻게 짓는가 | `docs/03_ARCHITECTURE.md`, `docs/04_DATA_MODEL.md`, `docs/05_API.md` |
| 어떻게 보이는가 | `docs/06_DESIGN_SYSTEM.md`, `docs/design/tokens.ts` |
| 화면을 어떻게 그리는가 | **`docs/design/mockups/IMPLEMENTATION_GUIDE.md`** + 목업 이미지 `png/` + 소스 `source/` (화면 티켓 필수) |
| 지금 할 일 | `docs/07_BACKLOG.md` (티켓 `T-xxx`) |

문서와 코드가 다르면 **코드를 문서에 맞춘다.** 문서가 틀렸다고 판단되면 코드를 바꾸지 말고 PR 설명에 "문서 수정 제안"으로 적는다.

## 1. 저장소 구조
```
apps/mobile      Expo 앱 (Expo Router, TypeScript) — 1차는 웹앱(PWA) 빌드, 2차 iOS·Android
apps/web         Next.js 웹사이트 (WEB-01~10)
packages/core    순수 TS 도메인 로직 (레이팅·핸디캡·편짜기·XP·용량·규칙 검색·회칙 파서·zod 스키마)
packages/config  eslint·tsconfig 공통
supabase/        migrations, functions(Edge), seed, tests(pgTAP)
docs/            설계 문서
```
- 패키지 관리: **pnpm workspaces**. 루트에서 `pnpm i`, `pnpm -r test`, `pnpm -r lint`, `pnpm -r typecheck`
- Node LTS, TypeScript `strict: true`

## 2. 절대 규칙 (어기면 리뷰에서 반려)
1. **권한은 DB에서.** 모든 테이블 RLS ON. 화면에서 숨기는 것만으로 권한을 구현하지 않는다. 권한 판정은 `is_club_member`, `is_club_admin`, `can_make_teams`, `can_invite`, `can_pay_for_club` 함수만 쓴다.
2. **서버 전용 값은 클라이언트가 쓰지 않는다:** `player_ratings`, `rating_events`, `xp_events`, `club_members.xp/level`, `storage_usage`, `club_subscriptions`, `audit_logs`.
3. **계산 로직은 `packages/core`에만.** 레이팅·핸디캡·편짜기·XP·용량 공식을 앱이나 Edge Function에 다시 쓰지 않는다. `packages/core`는 외부 의존성 0, 플랫폼 API 사용 금지(날짜는 epoch ms).
4. **DB 변경은 마이그레이션 파일로만.** `supabase/migrations/NNNN_<이름>.sql`. 운영 DB 직접 수정 금지. 마이그레이션마다 pgTAP 테스트 동반. **번호는 PR을 올릴 때 main의 마지막 번호 + 1**로 하고, 다른 PR 몫으로 번호를 비워 두지 않는다. **DB 마이그레이션이 있는 PR은 한 번에 하나만 연다**(마이그레이션 없는 PR은 동시에 열어도 된다). 앞 PR이 머지된 뒤 main 마지막 번호 + 1로 다음을 올린다. 머지 전에 main이 그 번호를 먼저 쓰면 rebase하고 번호를 다시 붙인다(`deploy-dev`의 `db push`는 이미 적용된 마지막 번호보다 작은 번호를 넣지 못한다).
5. **화면에서 Supabase 직접 호출 금지.** `src/features/<feature>/api.ts`를 거친다. 응답은 zod로 검증.
6. **색·크기 값 직접 쓰기 금지.** `src/ui/tokens.ts`의 토큰만 쓴다. 클럽 테마 색은 커버·상단 띠에만.
7. **문자열 하드코딩 금지.** 모든 사용자 문구는 i18n 키(`ko`, `en` 동시 추가). 날짜는 UTC 저장, 사용자 타임존 표시.
8. **비밀값을 코드·커밋에 넣지 않는다.** 앱에는 Supabase anon key와 공개 URL만. R2 키·웹훅 서명키·서비스 롤 키는 Edge Function secrets.
9. **미디어는 서버를 거치지 않는다.** 서명 URL로 앱 ↔ R2 직접 전송. 업로드 전 용량 예약 필수.
10. **공식 규칙 원문을 저장소에 넣지 않는다.** 요약 + 조항 번호 + 원문 링크만 (저작권).
11. **웹앱 먼저.** 1차 출시는 웹앱(PWA)이다(ADR-07). 기능은 모바일 브라우저·카톡 인앱 브라우저에서 동작해야 완료이며, 플랫폼 차이는 `src/lib/platform/` 어댑터에서만 처리한다.
12. **목업을 따른다.** 목업이 있는 화면은 `docs/design/mockups/IMPLEMENTATION_GUIDE.md`의 순서대로 이미지·소스를 확인하고, 영역 순서·문구·상태 표시·접근성 라벨을 목업과 같게 만든다. 값(색·크기)은 토큰으로 바꾼다. PR에 목업과 구현 캡처를 나란히 붙인다.

## 3. 작업 방식
- **티켓 단위로 일한다.** 한 PR = 한 티켓(`T-xxx`). 브랜치 `feat/T-xxx-짧은-이름`, `fix/…`, `chore/…`
- 커밋 메시지: `T-xxx: 무엇을 했는지` (한국어 가능). 한 커밋에 한 가지 변경
- 티켓의 **완료 조건(DoD)** 을 모두 만족해야 PR을 연다. PR 설명에 관련 `FR`·`SCR` ID와 스크린샷(화면 작업)을 붙인다
- 머지 전후에 사람이 해야 하는 설정(Edge Function secrets, 카카오·Google 콘솔 등록, GitHub Secrets, 대시보드 토글 등)이 있으면 PR 본문 **맨 위**에 `## ⚠️ 사용자 작업` 섹션을 두고 `- [ ]` 체크박스로 적는다. 항목마다 어디서(메뉴 경로) 무엇을(이름만, 값은 쓰지 않음) 하는지와 안 하면 생기는 증상을 쓴다. 없으면 섹션을 넣지 않는다
- 새 기능에는 테스트를 같이 쓴다 (아래 4장). 테스트 없는 기능 PR은 반려
- 막히면 추측해서 진행하지 말고 PR/이슈에 질문을 남긴다. 특히 요구사항 해석, 데이터 구조 변경, 보안 정책

## 4. 테스트 규칙 (Codex 주 담당)
| 대상 | 도구 | 위치 | 기준 |
|---|---|---|---|
| `packages/core` | Vitest | `packages/core/**/*.test.ts` | 분기 커버리지 90% 이상, 문서의 테스트 벡터(04_DATA_MODEL 5.2) 전부 포함 |
| RLS·DB 함수 | pgTAP | `supabase/tests/*.sql` | 04_DATA_MODEL 12장 패턴별 필수 테스트 |
| Edge Functions | Deno test | `supabase/functions/<fn>/*.test.ts` | 오류 코드(05_API 1.3) 경로마다 1개 이상 |
| 앱 컴포넌트·훅 | Jest + RNTL | `apps/mobile/**/__tests__` | 접근성 라벨 쿼리(`getByRole`)로 작성 |
| E2E (1차 웹앱) | Playwright | `apps/mobile/e2e-web/*.spec.ts` | 02_IA의 FLOW 단위, 08_TEST_PLAN 7장 |
| E2E (2차 네이티브) | Maestro | `apps/mobile/e2e/*.yaml` | 같은 시나리오 |
| 화면 대조 | Playwright 캡처 | `artifacts/screens/` | 목업과 나란히 PR 코멘트 (IMPLEMENTATION_GUIDE 7장) |
- 테스트 이름은 한국어 문장 허용: `it('상대팀 1명이 확인하면 확정된다')`
- 시간·난수는 주입한다(테스트에서 고정). 편짜기는 시드 고정
- public 스키마에 함수를 새로 만들면 `supabase/tests/0010_function_privileges.test.sql` allow-list와 `0010_function_privileges.sql`(또는 후속 권한 마이그레이션)의 grant를 함께 갱신한다. authenticated EXECUTE 집합이 allow-list와 정확히 같아야 한다.
- 새 실시간 채널은 전부 `{ config: { private: true } }`로 열고, 같은 PR에 `realtime.messages` RLS 정책(토픽 정규식 검사 뒤 캐스트, 권한 함수로 판정)과 pgTAP을 함께 넣는다(05_API §4).
- 새 테이블 마이그레이션에는 `authenticated`/`anon`에 대한 table `grant`를 직접 적는다. 플랫폼 기본 grant에 의존하지 말고, RLS·클라이언트 직접 접근에 필요한 연산만 허용한다(RPC 전용 쓰기는 grant하지 않음).

## 5. 코드 스타일
- ESLint + Prettier(기본값, 100열). `any` 금지(불가피하면 `// reason:` 주석)
- 파일명: 컴포넌트 `PascalCase.tsx`, 그 외 `camelCase.ts`. SQL은 `snake_case`
- 컴포넌트는 함수형 + 훅. 서버 상태는 TanStack Query, 클라이언트 상태는 Zustand
- 접근성: 모든 터치 요소 `accessibilityRole`·`accessibilityLabel`, 최소 48dp
- 오류 메시지는 05_API의 `message_key`를 i18n으로 표시

## 6. 하지 말 것
- 문서에 없는 기능을 "있으면 좋을 것 같아서" 추가하지 않는다
- 라이브러리 추가는 PR 설명에 이유를 쓴다. 같은 일을 하는 라이브러리를 두 개 쓰지 않는다
- 결제·개인정보·권한 관련 코드를 테스트 없이 바꾸지 않는다
- 생성 파일(`tokens.css`, 빌드 결과물)을 손으로 고치지 않는다

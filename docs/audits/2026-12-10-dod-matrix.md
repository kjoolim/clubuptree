# DoD 전수 점검표 (M0~M4) — 2026-12-10

- 근거: `docs/audits/2026-12-10-conformance-audit.md` 3.2. 기준 문서는 `docs/07_BACKLOG.md`의 완료 조건(DoD) 열
- 대상: main `84ac49b`(감사 문서 머지 직후) 코드. 각 DoD 칸을 한 항목씩 나눠 코드·라우트·테스트를 직접 찾아 판정했다
- 상태 기준(감사 3.0-4): **완료** = 사용자가 화면에서 도달해 끝까지 쓸 수 있음(화면이 없는 항목은 코드+테스트 존재) · **부분** = 일부만 있거나 RPC·core만 있고 화면 진입이 없음 · **누락** = 없음
- `(추가)`·`(감사)` 표시 행은 DoD 칸에는 없지만 목업·IMPLEMENTATION_GUIDE·감사 2장에서 요구하는 항목이다
- 화면 캡처 근거: `bash scripts/screens.sh` → `artifacts/screens/compare/<SCR>.png` (CI `screens` 잡 아티팩트)

## 1. 집계

| 티켓 | 완료 | 부분 | 누락 |
|---|---:|---:|---:|
| T-001 모노레포 뼈대 | 7 | 1 | 0 |
| T-002 Expo 앱 생성 (웹 우선) | 10 | 1 | 0 |
| T-003 packages/core 뼈대 | 4 | 0 | 0 |
| T-004 Supabase 로컬 + 핵심 스키마 | 6 | 0 | 0 |
| T-005 CI | 5 | 0 | 1 |
| T-006 다국어 | 3 | 0 | 0 |
| T-007 UI 기본 컴포넌트 | 17 | 1 | 4 |
| T-008 환경·오류 추적 | 3 | 0 | 0 |
| T-009 오프라인 아웃박스 | 6 | 0 | 0 |
| T-010 로그인·프로필 (웹) | 9 | 1 | 0 |
| T-011 클럽 만들기 | 4 | 1 | 0 |
| T-012 초대 링크·카톡 공유 | 2 | 6 | 0 |
| T-013 초대 착지(웹앱) | 1 | 2 | 2 |
| T-014 가입 처리 | 2 | 2 | 0 |
| T-015 클럽 전환·회원 목록 | 0 | 3 | 0 |
| T-016 클럽 내 표시 이름 | 1 | 2 | 1 |
| T-017 나가기·강퇴·재가입·Owner 넘기기 | 9 | 1 | 1 |
| T-018 클럽 설정 화면 | 1 | 4 | 4 |
| T-019 명부 회원·폐쇄 운영 | 9 | 3 | 1 |
| T-020 일정 스키마·생성 | 2 | 1 | 6 |
| T-021 일정 목록·상세·참석 응답 | 5 | 1 | 2 |
| T-022 출석 | 2 | 2 | 0 |
| T-023 공지 | 4 | 0 | 0 |
| T-024 알림 파이프라인 (웹 푸시) | 6 | 3 | 0 |
| T-025 회비 장부 | 3 | 1 | 0 |
| T-028 찬조 내역 | 6 | 3 | 0 |
| T-026 카톡 공유 카드(일정) | 0 | 0 | 1 |
| T-030 core: 족구 Elo | 5 | 0 | 0 |
| T-031 core: 자동 편짜기 | 8 | 0 | 0 |
| T-032 경기·레이팅 스키마 | 6 | 2 | 0 |
| T-033 편짜기 화면 | 4 | 3 | 2 |
| T-034 족구 경기 입력 | 3 | 1 | 3 |
| T-035 확인·이의제기·자동 확정 | 6 | 1 | 0 |
| T-036 랭킹·개인 기록 | 6 | 1 | 0 |
| T-037 시즌 | 1 | 2 | 0 |
| T-038 확정 경기 수정 | 4 | 0 | 0 |
| T-040 core: 클럽 핸디캡 | 6 | 0 | 0 |
| T-041 골프 스키마·함수 | 2 | 2 | 0 |
| T-042 골프 라운드 입력 | 7 | 1 | 0 |
| T-043 골프 조편성 | 6 | 3 | 5 |
| T-044 월례회 | 0 | 3 | 2 |
| T-045 골프 통계·랭킹 | 4 | 0 | 0 |
| T-046 조건별 핸디 정책 | 5 | 3 | 0 |
| T-047 시상·중복 수상 방지 | 4 | 1 | 1 |
| T-048 시상 취소(revoke_award) | 0 | 0 | 4 |
| **합계** | **202** | **64** | **40** |

## 2. 감사 2장에 없던 추가 발견

| # | 발견 | 위치 | 영향 | 넣을 수정 티켓 |
|---|---|---|---|---|
| 1 | 활성 클럽이 메모리에만 있음. `/club/switch`에서만 정해지고 새로고침·클럽 생성 직후에는 비어 있음 | `apps/mobile/src/features/club/clubStore.ts` | 새로고침하면 초대·설정·회원·일정 만들기·기록이 빈 화면이 되거나 버튼이 숨음 | T-021b(홈 다음 일정)와 함께, 또는 별도 `T-015a` |
| 2 | 골프 조편성 화면이 모든 회원 핸디를 `24`로 고정해서 자동 균형이 실제 핸디를 쓰지 않음 | `apps/mobile/src/features/teams/screens/GroupsScreen.tsx` L72 | 조별 평균 핸디·"균형 좋음" 표시가 의미 없음 (파일럿 핵심 기능) | T-043a |
| 3 | 조 인원·조 수 선택 UI 없음(`group_size: 4` 고정) | `GroupsScreen.tsx` L201 | DoD "조 인원 2~4명·조 수 지정" 미충족 | T-043a |
| 4 | `revoke_award` RPC·화면·pgTAP 전부 없음 | – | T-048 DoD 전체 누락 | 새 티켓 필요(감사 3.3 표에 없음) |
| 5 | RSVP가 아웃박스를 거치지 않고 RPC 직접 호출 | `apps/mobile/src/features/events/screens/EventDetailScreen.tsx` | T-021 DoD "아웃박스 경유" 미충족, 오프라인 응답 유실 | T-021a |
| 6 | 일정 상세의 [미정] 버튼이 응답 전에도 `soft`(연녹색) 스타일이라 선택된 것처럼 보임 | `EventDetailScreen.tsx` L218 | 응답 상태 오해 | T-021a |
| 7 | 일정 **수정** 화면 없음(생성만) | `apps/mobile/src/features/events/screens/EventEditorScreen.tsx` | T-020 DoD "생성·수정" 미충족 | T-020a |
| 8 | 멀리건 체크가 로컬 규칙 없이도 항상 보임 | `apps/mobile/src/features/matches/screens/GolfInputScreen.tsx` | IMPLEMENTATION_GUIDE §5.7 위반 | 3.3 8번(나머지 화면) |
| 9 | QR 출석: 화면에 QR 이미지가 아니라 토큰 문자열만, 스캔 화면(`/scan`)으로 가는 버튼 없음 | `AttendanceScreen.tsx`, `app/scan.tsx` | T-022 QR 출석을 실제로 쓸 수 없음 | 새 티켓 필요 |
| 10 | 운영진 가입 승인·거절, 강퇴, 다른 회원 표시 이름 수정 화면 없음(RPC만) | `features/invites/acceptApi.ts`, `features/club/membershipApi.ts` | 승인제 클럽 운영 불가 | 새 티켓 필요 |
| 11 | 클럽 설정에 실명 필수·자동 확정 시간·족구 세트 규칙·편짜기 권한/상시 진행자 항목 없음 | `apps/mobile/src/features/club/screens/ClubSettingsScreen.tsx` | T-018 DoD 4항목 누락. 족구 입력이 클럽 규칙을 쓰게 바꿔도(T-034a) 운영진이 규칙을 바꿀 화면이 없음 | T-034a와 함께 또는 `T-018a` |
| 12 | T-007 공용 컴포넌트 `ScoreStepper`·`NumberPad`·`RankRow`, 카탈로그 `/dev/ui` 없음 | `apps/mobile/src/ui/` | 화면마다 같은 모양을 새로 만듦(감사 3.0-3 위반 원인) | T-034a(ScoreStepper), 3.3 8번(RankRow·NumberPad) |
| 13 | 명부 회원 계정 연결 링크를 발급하는 버튼이 없어 `/roster/claim/[token]`에 도달 불가 | `apps/mobile/src/features/roster/` | 명부 회원 → 실제 계정 전환 불가 | 새 티켓 필요 |
| 14 | 명예의 전당·피드 연동이 TODO(T-052/T-050 대기) | `supabase/migrations/0050_monthly_meeting.sql` `hook_tournament_results` | T-044·T-047 DoD 일부 | M5에서 처리(일정상 맞음) |

## 3. 티켓별 점검

### M0. 기반

#### T-001 모노레포 뼈대

| DoD 항목 | 구현 위치 | 화면 진입 경로 | 테스트 | 상태 | 비고 |
|---|---|---|---|---|---|
| pnpm workspaces(`apps/*`, `packages/*`) | `pnpm-workspace.yaml`, `package.json` | 해당 없음 | `scripts/verify-workspace.mjs` | 완료 | |
| `packages/config` eslint | `packages/config/eslint/index.js` | 해당 없음 | `packages/config/config.test.mjs` | 완료 | |
| `packages/config` prettier | `.prettierrc`, 루트 `prettier` | 해당 없음 | 없음 | 부분 | config 패키지 내 prettier 없음 |
| `packages/config` tsconfig strict | `packages/config/tsconfig.base.json`, `tsconfig/library.json` | 해당 없음 | `packages/config/config.test.mjs` | 완료 | |
| 루트 스크립트 `lint`·`typecheck`·`test` | `package.json` | 해당 없음 | 없음 | 완료 | |
| `.editorconfig` | `.editorconfig` | 해당 없음 | 없음 | 완료 | |
| `.gitignore` | `.gitignore` | 해당 없음 | 없음 | 완료 | |
| `.env.example` | `.env.example` | 해당 없음 | 없음 | 완료 | |

#### T-002 Expo 앱 생성 (웹 우선)

| DoD 항목 | 구현 위치 | 화면 진입 경로 | 테스트 | 상태 | 비고 |
|---|---|---|---|---|---|
| Expo Router 앱(`apps/mobile`) | `apps/mobile/app/`, `package.json` | `/` → 온보딩/로그인/탭 | `apps/mobile/e2e-web/screens.spec.ts` | 완료 | |
| 웹 출력 `single`/SPA | `apps/mobile/app.config.ts` (`web.output`) | 해당 없음 | CI `export:web` | 완료 | |
| `expo export -p web` 빌드 | `apps/mobile/package.json` `export:web` | 해당 없음 | `.github/workflows/ci.yml` | 완료 | |
| PWA 매니페스트·아이콘·테마색 | `apps/mobile/public/manifest.json`, `public/logo*.png`, `app.config.ts` | 해당 없음 | CI manifest/sw 검사 | 완료 | |
| 4탭(홈·기록·랭킹·클럽) | `apps/mobile/app/(tabs)/_layout.tsx` 등 | 하단 탭 | 없음 | 완료 | |
| 상단 공통 바 | `apps/mobile/src/ui/TopBar.tsx`, `(tabs)/_layout.tsx` | 탭 상단 | `apps/mobile/src/ui/__tests__/TopBar.test.tsx` | 완료 | |
| `docs/design/tokens.ts` → `src/ui/tokens.ts` | `apps/mobile/src/ui/tokens.ts` (docs와 동일) | 해당 없음 | 없음 | 완료 | docs 사본 유지 |
| Pretendard 웹폰트·앱 번들 | `apps/mobile/public/index.html`, `assets/fonts/Pretendard-*.ttf`, `app/_layout.tsx` | 해당 없음 | 없음 | 완료 | |
| 라이트·다크 `useTheme()` | `apps/mobile/src/ui/theme.tsx`, `tokens.ts` | 시스템 테마 연동 | `apps/mobile/src/ui/__tests__/useTheme.test.tsx` | 완료 | |
| `src/lib/platform/` 어댑터·인터페이스 | `apps/mobile/src/lib/platform/*` | 해당 없음 | `platform/__tests__/*` | 완료 | |
| 모바일 Safari·Chrome·카톡 인앱 표시 확인 | `KakaoInAppBanner` 등 코드만 | 해당 없음 | `KakaoInAppBanner.test.tsx` (감지만) | 부분 | 실기기 확인 증거 없음 |

#### T-003 packages/core 뼈대

| DoD 항목 | 구현 위치 | 화면 진입 경로 | 테스트 | 상태 | 비고 |
|---|---|---|---|---|---|
| 폴더 rating/teams/gamification/media/rules/bylaws/sports/schemas | `packages/core/src/*` | 해당 없음 | 없음 | 완료 | 일부 `.gitkeep`만 |
| Vitest·커버리지 설정 | `packages/core/vitest.config.ts` | 해당 없음 | 설정 자체 | 완료 | 임계 80%(뼈대) |
| 샘플 테스트 1개 | `packages/core/src/math/clamp.test.ts` | 해당 없음 | 동 파일 | 완료 | |
| 빌드 → `supabase/functions/_shared/` 복사 | `scripts/copy-core-to-shared.mjs`, `build:shared` | 해당 없음 | CI Deno job | 완료 | |

#### T-004 Supabase 로컬 + 핵심 스키마

| DoD 항목 | 구현 위치 | 화면 진입 경로 | 테스트 | 상태 | 비고 |
|---|---|---|---|---|---|
| `supabase init`/로컬 설정 | `supabase/config.jsonc` | 해당 없음 | CI `supabase start` | 완료 | |
| 마이그레이션 `0001_core.sql`(타입·profiles·clubs·members·settings·invites) | `supabase/migrations/0001_core.sql` | 해당 없음 | `supabase/tests/0001_core_rls.test.sql` | 완료 | |
| 권한 함수 `is_club_member`·`is_club_admin`·`can_invite`·`can_pay_for_club` | `supabase/migrations/0001_core.sql` | 해당 없음 | `0001_core_rls.test.sql` | 완료 | |
| `club_directory` 뷰 | `supabase/migrations/0001_core.sql` | 해당 없음 | 없음 | 완료 | |
| RLS P1·P2·P3·P9 | `supabase/migrations/0001_core.sql` | 해당 없음 | `0001_core_rls.test.sql` | 완료 | |
| pgTAP: 다른 클럽 차단·운영진 쓰기·초대 권한 2종 | `supabase/tests/0001_core_rls.test.sql` | 해당 없음 | 동 파일 | 완료 | |

#### T-005 CI

| DoD 항목 | 구현 위치 | 화면 진입 경로 | 테스트 | 상태 | 비고 |
|---|---|---|---|---|---|
| GHA lint | `.github/workflows/ci.yml` | 해당 없음 | 워크플로 | 완료 | |
| GHA typecheck | `.github/workflows/ci.yml` | 해당 없음 | 워크플로 | 완료 | |
| GHA Vitest | `.github/workflows/ci.yml` (`pnpm test`) | 해당 없음 | 워크플로 | 완료 | |
| GHA Jest | 동일 (`apps/mobile` jest) | 해당 없음 | 워크플로 | 완료 | |
| `supabase start`+마이그레이션+pgTAP | `.github/workflows/ci.yml` job `supabase-pgtap` | 해당 없음 | 워크플로 | 완료 | |
| PR 필수 체크로 지정 | – | 해당 없음 | – | 누락 | 확인 불가(GitHub 설정) |

#### T-006 다국어

| DoD 항목 | 구현 위치 | 화면 진입 경로 | 테스트 | 상태 | 비고 |
|---|---|---|---|---|---|
| i18next + expo-localization | `apps/mobile/src/lib/i18n/index.ts`, `package.json` | 앱 전역 | `apps/mobile/src/lib/i18n/__tests__/i18n.test.ts` | 완료 | |
| `ko`/`en` 네임스페이스 | `apps/mobile/src/locales/{ko,en}/common.json` | 해당 없음 | i18n 테스트 | 완료 | common만 |
| 누락 키 검사 스크립트(CI) | `scripts/check-i18n-keys.mjs`, CI `i18n:check` | 해당 없음 | 스크립트 exit | 완료 | |

#### T-007 UI 기본 컴포넌트

| DoD 항목 | 구현 위치 | 화면 진입 경로 | 테스트 | 상태 | 비고 |
|---|---|---|---|---|---|
| Button | `apps/mobile/src/ui/Button.tsx` | 다수 화면 | `ui/__tests__/components.test.tsx` | 완료 | |
| Card | `apps/mobile/src/ui/Card.tsx` | 화면 조합 | 동 테스트 | 완료 | |
| ListRow | `apps/mobile/src/ui/ListRow.tsx` | 다수 화면 | 동 테스트 | 완료 | |
| Chip | `apps/mobile/src/ui/Chip.tsx` | 화면 조합 | 동 테스트 | 완료 | |
| Badge | `apps/mobile/src/ui/Badge.tsx` | 화면 조합 | 동 테스트 | 완료 | |
| SegmentedControl | `apps/mobile/src/ui/SegmentedControl.tsx` | 생성/설정 등 | 동 테스트 | 완료 | |
| Toggle | `apps/mobile/src/ui/Toggle.tsx` | 화면 조합 | 동 테스트 | 완료 | |
| BottomActionBar | `apps/mobile/src/ui/BottomActionBar.tsx` | 화면 조합 | 동 테스트 | 완료 | |
| TabBar | `apps/mobile/src/ui/TabBar.tsx` + Expo Tabs | 하단 탭 | 동 테스트 | 완료 | |
| TopBar | `apps/mobile/src/ui/TopBar.tsx` | 탭 상단 | `TopBar.test.tsx` | 완료 | |
| EmptyState | `apps/mobile/src/ui/EmptyState.tsx` | 화면 조합 | 동 테스트 | 완료 | |
| Skeleton | `apps/mobile/src/ui/Skeleton.tsx` | 화면 조합 | 동 테스트 | 완료 | |
| Banner | `apps/mobile/src/ui/Banner.tsx` | 다수 화면 | 동 테스트 | 완료 | |
| ProgressBar | `apps/mobile/src/ui/ProgressBar.tsx` | 화면 조합 | 동 테스트 | 완료 | |
| LevelAvatar | `apps/mobile/src/ui/LevelAvatar.tsx` | TopBar 등 | 동 테스트 | 완료 | |
| ScoreStepper | – | – | 없음 | 누락 | 컴포넌트 없음 |
| NumberPad | – | – | 없음 | 누락 | 컴포넌트 없음 |
| RankRow | – | – | 없음 | 누락 | 컴포넌트 없음 |
| 토큰 `warningSoft`·`onWarningSoft` | `apps/mobile/src/ui/tokens.ts` | 해당 없음 | 없음 | 완료 | 대비 수치 검증 없음 |
| 토큰 `text.tabLabel`(13/16) | `apps/mobile/src/ui/tokens.ts` | 탭 라벨 | 없음 | 완료 | |
| `/dev/ui` 카탈로그(개발 전용) | – | – | 없음 | 누락 | 라우트·진입 없음 |
| 각 컴포넌트 Jest(역할·라벨·선택)·라이트·다크 | `ui/__tests__/components.test.tsx` | 해당 없음 | 동 파일 | 부분 | 3개 미구현·카탈로그 없음 |

#### T-008 환경·오류 추적

| DoD 항목 | 구현 위치 | 화면 진입 경로 | 테스트 | 상태 | 비고 |
|---|---|---|---|---|---|
| 환경별 Supabase URL/anon key | `apps/mobile/app.config.ts` `envFor` | 해당 없음 | `src/lib/__tests__/appConfig.test.ts` | 완료 | |
| Sentry(mobile) 연결 | `apps/mobile/src/lib/sentry.ts`, `app.config.ts` plugin | 앱 기동 시 init | 없음 | 완료 | DSN 없으면 no-op |
| 릴리스 태그 | `app.config.ts` `extra.release`, `getReleaseTag` | 해당 없음 | `env.test.ts` | 완료 | |

#### T-009 오프라인 아웃박스

| DoD 항목 | 구현 위치 | 화면 진입 경로 | 테스트 | 상태 | 비고 |
|---|---|---|---|---|---|
| `KeyValueStore` 어댑터(웹 IndexedDB) | `lib/platform/keyValueStore.web.ts` | 해당 없음 | `outbox/__tests__/keyValueStore.test.ts` | 완료 | |
| 네이티브 MMKV 자리만 | `lib/platform/keyValueStore.native.ts` | 해당 없음 | 없음 | 완료 | |
| 순서 보장 전송·멱등키 | `lib/outbox/outbox.ts` | 해당 없음 | `outbox/__tests__/outbox.test.ts` | 완료 | |
| 재시도·실패 표시 훅 | `lib/outbox/useOutbox.ts` | 해당 없음 | outbox 테스트 | 완료 | |
| 오프라인 띠 컴포넌트 | `lib/outbox/OfflineBanner.tsx`, 탭 레이아웃 | 탭 상단(오프라인 시) | `OfflineBanner.test.tsx` | 완료 | |
| 단위 테스트(재전송·중복·가짜 저장소) | `lib/outbox/__tests__/*` | 해당 없음 | 동 폴더 | 완료 | |

---

### M1. 계정·클럽·가입

#### T-010 로그인·프로필 (웹)

| DoD 항목 | 구현 위치 | 화면 진입 경로 | 테스트 | 상태 | 비고 |
|---|---|---|---|---|---|
| `AuthProvider` 웹 구현 | `apps/mobile/src/lib/auth/AuthContext.tsx` | `/` 미로그인 → `/login` | `AuthContext.test.tsx` | 완료 | |
| 카카오 OAuth 리다이렉트 | `AuthContext.tsx`, `LoginScreen.tsx` | 로그인 → 카카오 버튼 | `LoginScreen.test.tsx` | 완료 | |
| Google OAuth 리다이렉트 | 동일 | 로그인 → Google | LoginScreen 테스트 | 완료 | |
| 이메일 OTP(필수) | `LoginScreen.tsx` + AuthContext OTP | 로그인 이메일 섹션 | LoginScreen 테스트 | 완료 | |
| Apple(플래그 시) | `appleEnabled`/`EXPO_PUBLIC_APPLE_AUTH` | 플래그 켜면 버튼 | 없음 | 완료 | 계정 준비 전 숨김 |
| 카톡 인앱에서 카카오 로그인 확인 | 인앱 배너만(`KakaoInAppBanner`) | 카톡 UA 시 배너 | 배너 테스트 | 부분 | 로그인 E2E 확인 불가 |
| 첫 로그인 profiles(닉·사진) | `features/auth/api.ts` `ensureProfile` | 로그인 후 자동 | `ensureProfile.test.ts` | 완료 | |
| 언어 선택 | `SetupProfileScreen.tsx` | `/setup-profile` | 없음 | 완료 | `/`→setup |
| 로그아웃 | `StartClubScreen.tsx` `signOut` | `/start` 로그아웃 | 없음 | 완료 | |
| 세션 복원 | `AuthContext` `getSession` | 앱 재진입 | AuthContext 테스트 | 완료 | |

#### T-011 클럽 만들기

| DoD 항목 | 구현 위치 | 화면 진입 경로 | 테스트 | 상태 | 비고 |
|---|---|---|---|---|---|
| RPC `create_club`(설정·홈·storage Free·Owner·직책3·임기) | `supabase/migrations/0002_create_club.sql` | 해당 없음 | `supabase/tests/0002_create_club.test.sql` | 완료 | |
| 템플릿 3종 선택 화면 | `CreateClubScreen.tsx` step `template` | `/start` → 클럽 만들기 → `/club/new` | `CreateClubScreen.test.tsx` | 완료 | |
| 운영 설정 1장(방식·임기·직책, 건너뛰기) | `CreateClubScreen.tsx` step `ops` | 동일 플로우 | 동 테스트 | 완료 | 직책은 기본 문구만 |
| 만든 뒤 클럽 홈 이동 | `CreateClubScreen` → `/home?clubId=` | 생성 완료 후 | createClub 테스트 | 부분 | clubStore 미설정·리로드 끊김 |
| `club_titles`·`club_terms` 테이블 생성 | `0002_create_club.sql` | 해당 없음 | `0002_create_club.test.sql` | 완료 | |

#### T-012 초대 링크·카톡 공유

| DoD 항목 | 구현 위치 | 화면 진입 경로 | 테스트 | 상태 | 비고 |
|---|---|---|---|---|---|
| RPC `create_invite` | `supabase/migrations/0003_invites.sql`, `invites/api.ts` | 클럽 탭 → 초대 링크 관리 `/club/invites` | `0003_invites.test.sql`, `invitesApi.test.ts` | 부분 | activeClub 없으면 버튼 숨김 |
| RPC `list_invites` | 동일 | 동일 | 동 테스트 | 부분 | 상동 |
| RPC `revoke_invite` | 동일 | 동일(행 탭 폐기) | 동 테스트 | 부분 | 상동 |
| 6자리 코드(혼동 문자 제외) | `generate_invite_code` in `0003_invites.sql` | 해당 없음 | `0003_invites.test.sql` | 완료 | |
| 만료·사용 한도 | RPC 파라미터(UI 미노출) | – | `0004_accept_invite.test.sql` | 부분 | 생성 UI 기본 null |
| 카카오 공유 카드(클럽명·엠블럼·회원 수) | `lib/platform/share.ts`, `InviteLinksScreen.tsx` | 초대 생성 직후 Web Share | 없음 | 부분 | 카카오 SDK·엠블럼 없음, count=0 |
| 링크 관리 화면 | `InviteLinksScreen.tsx`, `app/club/invites.tsx` | 클럽 탭 → 초대 | `invitesApi.test.ts` | 부분 | 스토어 의존 |
| pgTAP 초대 권한 정책 2종 | `0001_core_rls.test.sql`, `0003_invites.test.sql` | 해당 없음 | 동 파일 | 완료 | |

#### T-013 초대 착지(웹앱)

| DoD 항목 | 구현 위치 | 화면 진입 경로 | 테스트 | 상태 | 비고 |
|---|---|---|---|---|---|
| `<도메인>/i/{code}` | – (`apps/web` 없음) | – | 없음 | 누락 | T-081 웹 착지 미존재 |
| [바로 시작] → `app…/invite/{code}` | – | – | 없음 | 누락 | |
| 로그인 후 초대 복귀(리다이렉트 보존) | `lib/auth/redirect.ts`, `InviteLandingScreen.tsx` | `/invite/{code}` → 로그인 → 복귀 | `redirect.test.ts`, InviteLanding 테스트 | 완료 | 앱 내 경로 |
| `preview_invite` 화면 | `InviteLandingScreen.tsx`, `app/invite/[code]/index.tsx` | 라우트만 있음(진입 버튼 없음) — 딥링크 `/invite/{code}` | `InviteLandingScreen.test.tsx` | 부분 | 웹 `/i/` 진입 없음 |
| 만료·차단 안내 | preview 실패 시 `invites.landing.invalid` | `/invite/{code}` | pgTAP 만료는 accept 쪽 | 부분 | 만료/차단 구분 문구 없음 |

#### T-014 가입 처리

| DoD 항목 | 구현 위치 | 화면 진입 경로 | 테스트 | 상태 | 비고 |
|---|---|---|---|---|---|
| RPC `accept_invite`(자동/승인·실명·회칙 자리·복원) | `supabase/migrations/0004_accept_invite.sql`, `acceptApi.ts` | `/invite/{code}/join` | `0004_accept_invite.test.sql` | 완료 | |
| 가입 대기 화면 | `app/invite/[code]/join.tsx` pending UI | 가입 후 pending | 없음 | 완료 | |
| 운영진 `approve_member`/`reject_member` UI | `acceptApi.ts`만 | – | pgTAP privileges | 부분 | 승인 UI 없음 |
| 승인·거절 푸시 자리 | `0004_accept_invite.sql` 주석 | 해당 없음 | 없음 | 부분 | 주석만 |

#### T-015 클럽 전환·회원 목록

| DoD 항목 | 구현 위치 | 화면 진입 경로 | 테스트 | 상태 | 비고 |
|---|---|---|---|---|---|
| 상단 클럽 전환 | `TopBar.tsx` → `/club/switch`, `ClubSwitchScreen.tsx` | 상단 클럽명 ▾ | `TopBar.test.tsx` | 부분 | 리로드 후 재선택 필요 |
| 회원 목록(표시 이름·역할·레벨) | `MembersScreen.tsx`, `0005_members.sql` | 클럽 탭 → 회원 목록 `/club/members` | 없음 | 부분 | activeClub 필요·멤버 테스트 없음 |
| 운영진 회원 관리(역할 변경 Owner만) | `MembersScreen` + `set_member_role` | 동일(Owner) | 없음 | 부분 | UI 테스트 없음 |

#### T-016 클럽 내 표시 이름

| DoD 항목 | 구현 위치 | 화면 진입 경로 | 테스트 | 상태 | 비고 |
|---|---|---|---|---|---|
| RPC `set_display_name` | `supabase/migrations/0006_display_name.sql` | 해당 없음 | `0001_core_rls.test.sql` 일부 | 완료 | |
| 본인 수정 UI | `DisplayNameScreen.tsx` | 클럽 탭 → 표시 이름 `/club/display-name` | 없음 | 부분 | 스토어·테스트 약함 |
| 운영진 수정 UI | – (RPC만 허용) | – | 없음 | 누락 | 타인 편집 UI 없음 |
| `useMemberName()` 앱 전체 우선 사용 | `useMemberName.ts` | 헬퍼만 | `useMemberName.test.ts` | 부분 | 화면에서 미사용(목록은 SQL coalesce) |

#### T-017 나가기·강퇴·재가입·Owner 넘기기

| DoD 항목 | 구현 위치 | 화면 진입 경로 | 테스트 | 상태 | 비고 |
|---|---|---|---|---|---|
| RPC `leave_club` | `0007_leave_transfer.sql`, `membershipApi.ts` | 클럽 탭 → 멤버십 `/club/membership` | `0007_leave_transfer.test.sql` | 완료 | |
| RPC `remove_member` | `0007_leave_transfer.sql`, `membershipApi.ts` | – | `0007` Owner 강퇴 거부 | 부분 | 강퇴 UI 없음 |
| RPC `unblock_member` | 동일 + `MembershipScreen` | `/club/membership` 차단 목록 | 없음 | 완료 | |
| RPC `transfer_ownership` | 동일 + MembershipScreen | `/club/membership` | `0007_leave_transfer.test.sql` | 완료 | |
| 감사 로그 | `remove_member`/`transfer_ownership` insert | 해당 없음 | 간접 | 완료 | leave는 미기록 |
| 중립 알림 문구 | SQL 주석「자리」만 | – | 없음 | 누락 | T-024 자리 |
| 랭킹에서 숨김 | `leave`→`left` + `get_leaderboard` active 필터 | 랭킹 탭 | `0044` 쪽 | 완료 | M3 함수에 의존 |
| pgTAP Owner 나가기 거부 | `0007_leave_transfer.test.sql` | 해당 없음 | 동 파일 | 완료 | |
| pgTAP Owner 강퇴 거부 | 동 파일 | 해당 없음 | 동 파일 | 완료 | |
| pgTAP 차단 재가입 거부 | `0004_accept_invite.test.sql` | 해당 없음 | 동 파일 | 완료 | |
| pgTAP 복원 시 xp 유지 | `0004_accept_invite.test.sql` | 해당 없음 | 동 파일 | 완료 | |

#### T-018 클럽 설정 화면

| DoD 항목 | 구현 위치 | 화면 진입 경로 | 테스트 | 상태 | 비고 |
|---|---|---|---|---|---|
| 가입 방식 | `ClubSettingsScreen.tsx` | 클럽 탭 → 클럽 설정 `/club/settings` | 없음 | 부분 | activeClub·테스트 없음 |
| 초대 권한 | 동일 | 동일 | 없음 | 부분 | 상동 |
| 실명 필수 | select만, UI 토글 없음 | – | 없음 | 누락 | |
| 공개 범위(P2 비활성 표시) | `ListRow` 안내 | `/club/settings` | 없음 | 완료 | |
| 운영 방식(초대/명부) | SegmentedControl | `/club/settings` | 없음 | 부분 | 스토어 의존 |
| 회원 공개 범위(`readonly_share`) | SegmentedControl | `/club/settings` | 없음 | 부분 | 상동 |
| 자동 확정 시간 | 필드 fetch만 | – | 없음 | 누락 | |
| 족구 세트 규칙 | – | – | 없음 | 누락 | |
| 편짜기 권한·상시 진행자 | `team_making_policy` fetch만 | – | 없음 | 누락 | |

#### T-019 명부 회원·폐쇄 운영

| DoD 항목 | 구현 위치 | 화면 진입 경로 | 테스트 | 상태 | 비고 |
|---|---|---|---|---|---|
| profiles 자리 계정 열 | `0009_roster.sql` `is_placeholder` 등 | 해당 없음 | `0009_roster.test.sql` | 완료 | |
| `roster_links` | `0009_roster.sql` | 해당 없음 | 동 테스트 | 완료 | |
| `member_private`(RLS P11) | `0009_roster.sql` | 해당 없음 | `0009` TC-DB-RS-02 | 완료 | |
| Edge `roster-add`(한 명·붙여넣기) | `supabase/functions/roster-add/`, `RosterScreen.tsx` | 클럽 탭 → 명부 `/club/roster` | `roster-add.test.ts` | 부분 | 엑셀 없음·스토어 의존 |
| Edge `roster-add` 엑셀 | – | – | 없음 | 누락 | |
| 명부 운영 시 초대·가입 차단 | `create_invite`/`accept_invite` 가드 | 해당 없음 | `0009_roster.test.sql` | 완료 | |
| 명부 표시 배지 | `RosterScreen` `Badge` | `/club/roster` | `RosterScreen.test.tsx` | 부분 | 명부 행 배지 완료. 경기·회원 목록 배지는 후속 |
| 계정 연결 링크 UI | `list_roster_members` + `RosterScreen` 행 [보내기] | 클럽 탭 → `/club/roster` | `RosterScreen.test.tsx`, `roster-claim.spec.ts` | 완료 | T-019a |
| `claim_roster_member` | `0009` + `RosterClaimScreen` 미리보기 | 딥링크 `/roster/claim/{token}` | `0009`·`0072`·`RosterClaimScreen.test.tsx` | 완료 | T-019a `preview_roster_claim` |
| `merge_member_references()` | `0009_roster.sql` (+후속 확장) | 해당 없음 | `0009` ACL·smoke | 완료 | |
| user_id 열 병합 목록 pgTAP | `0009_roster.test.sql` TC-DB-RS-04 | 해당 없음 | 동 파일 | 완료 | |
| 명부 낀 경기 → 운영진 확인 확정 | `0042`/`0043`/`0048` placeholder 가드 | 경기 확정 플로우(M3) | `0043…RS-06`, `0048` | 완료 | |
| 병합 후 출석·경기·레이팅·시상·찬조 이어짐 테스트 | merge smoke만 | 해당 없음 | `0009` merge smoke | 부분 | 도메인별 이어짐 미검증 |

---

### M2. 일정·소통

#### T-020 일정 스키마·생성

| DoD 항목 | 구현 위치 | 화면 진입 경로 | 테스트 | 상태 | 비고 |
|---|---|---|---|---|---|
| 마이그레이션 events·event_facilitators·event_rsvps·event_guest_rsvps·attendance·no_shows·notices·notice_reads | `supabase/migrations/0021_events.sql` | 해당 없음 | `supabase/tests/0021_events.test.sql` | 완료 | 파일명 0021(백로그 0002와 불일치) |
| RPC `upsert_event`(RRULE→12주 인스턴스) | `supabase/migrations/0021_events.sql`, `0028_event_notification_hooks.sql`; `apps/mobile/src/features/events/api.ts` | 해당 없음 | `supabase/tests/0021_events.test.sql`; `apps/mobile/src/features/events/__tests__/api.test.ts` | 완료 | WEEKLY BYDAY 12개 |
| 일정 생성 화면 SCR-403 | `apps/mobile/src/features/events/screens/EventEditorScreen.tsx`; `apps/mobile/app/event/new.tsx` | 클럽 탭 → 일정 만들기 / 일정 목록 → 만들기 (`/event/new`) | 없음 | 부분 | 이름·장소·시작·정원·매주만 |
| 일정 수정 화면 SCR-403 | – | – | 없음 | 누락 | id 로드·수정 UI 없음(RPC만 id 지원) |
| (추가) `events.kind` 선택(정기/월례회/친목) | – (에디터 `kind:'regular'` 고정) | 클럽 탭 → `/event/new` | 없음 | 누락 | 감사 §2.2·월례회 진입 불가 원인 |
| (추가) `ends_at` 편집 | – (시작+2h 하드코딩) | 해당 없음 | 없음 | 누락 | API·DB는 지원 |
| (추가) `rsvp_deadline` 편집 | – | 해당 없음 | 없음 | 누락 | API·DB는 지원 |
| (추가) `place_url` 편집 | – | 해당 없음 | 없음 | 누락 | API·DB는 지원 |
| (추가) `event_facilitators` 지정 | 테이블만 `0021_events.sql` | 해당 없음 | 없음(시드·편짜기 권한 테스트만) | 누락 | upsert/에디터 미연결 |

#### T-021 일정 목록·상세·참석 응답

| DoD 항목 | 구현 위치 | 화면 진입 경로 | 테스트 | 상태 | 비고 |
|---|---|---|---|---|---|
| RPC `rsvp` 정원→대기 | `supabase/migrations/0022_rsvp.sql`(·`0028` 알림); `apps/mobile/src/features/events/rsvpApi.ts` | 해당 없음 | `supabase/tests/0022_rsvp.test.sql` | 완료 | |
| RPC `rsvp` 대기 자동 승격 | 동상 | 해당 없음 | `supabase/tests/0022_rsvp.test.sql` | 완료 | |
| 일정 목록 SCR-402 | `EventsListScreen.tsx`; `app/events/index.tsx` | 클럽 탭 → 일정 목록 `/events` | 없음 | 완료 | |
| 하단 고정 응답 버튼 SCR-102 | `EventDetailScreen.tsx`; `app/event/[id]/index.tsx` | 클럽 탭 → 다음 일정/목록 → `/event/[id]` | `events/__tests__/EventDetailScreen.test.tsx` | 완료 | BottomActionBar 3버튼 |
| 참석 인원 Realtime | `EventDetailScreen.tsx` (`event_rsvps` channel) | `/event/[id]` | `EventDetailScreen.test.tsx`(구독 mock) | 완료 | |
| RSVP 아웃박스 경유 | – (`rsvpEvent` 직접 호출; outbox는 라이브러리만) | 해당 없음 | outbox 단위만 `lib/outbox/__tests__/*` | 누락 | DoD·규칙 위반 |
| 클럽 홈 `next_event` 블록 | – (`HomeScreen`에 없음; 클럽 탭에 단순 다음일정 CTA만) | 홈 탭 `/home`에는 없음 | 없음 | 누락 | 감사 §2.9 확인; RSVP 버튼 없는 클럽탭 요약만 |
| (추가) 상세 목업 정보카드(유형칩·종료·지도·마감·진행자·ProgressBar·아바타격자·공유) | `EventDetailScreen.tsx` 최소 구성만 | `/event/[id]` | `EventDetailScreen.test.tsx` | 부분 | 감사 §2.1 대부분 미반영 |

#### T-022 출석

| DoD 항목 | 구현 위치 | 화면 진입 경로 | 테스트 | 상태 | 비고 |
|---|---|---|---|---|---|
| 운영진 명단 체크(응답자 기본 체크) | `AttendanceScreen.tsx`; `attendanceApi.ts`; `app/event/[id]/attendance.tsx` | 일정 상세 → 출석 `/event/[id]/attendance` | `AttendanceScreen.test.tsx`; `attendanceApi.test.ts` | 완료 | going 전원 기본 on |
| QR(30초 서명 토큰) 표시 | `issue_attendance_qr` `0023_attendance.sql`; `AttendanceScreen` qr 모드 | 출석 → QR 세그먼트 | `0023_attendance.test.sql`; `attendanceApi.test.ts` | 부분 | 25s 갱신·토큰 문자열만(QR이미지 없음) |
| QR 스캔 | `ScanAttendanceScreen.tsx`; `check_in_qr`; `app/scan.tsx` | 라우트만 있음(진입 버튼 없음) | `0023_attendance.test.sql` | 부분 | 붙여넣기 UI; 카메라 없음·딥링크 미연결 |
| `confirm_attendance` 노쇼 기록 | `0023_attendance.sql`; `confirmAttendance` | 출석 → 확정 | `0023_attendance.test.sql`; Attendance 테스트 | 완료 | |

#### T-023 공지

| DoD 항목 | 구현 위치 | 화면 진입 경로 | 테스트 | 상태 | 비고 |
|---|---|---|---|---|---|
| 공지 작성 | `NoticeEditorScreen.tsx`; `notices/api.ts`; `0024_notices.sql`/`0025` | 클럽 탭 → 공지 → 작성 `/notice/new` | `0024_notices.test.sql`; `notices/__tests__/api.test.ts` | 완료 | |
| 공지 고정 | 에디터 Toggle `pinned`; RPC | 공지 작성 화면 | `0024_notices.test.sql`(상한 3) | 완료 | |
| 읽음 수 | `mark_notice_read`·목록/상세 `read_count` | 공지 목록·상세·홈 고정 | `0024_notices.test.sql` | 완료 | 상세 진입 시 자동 읽음 |
| 홈 `pinned_notice` 블록 | `HomeScreen.tsx`; `list_pinned_notices` | 홈 탭 | `0024_notices.test.sql` | 완료 | §5.1 순서상 next_event 뒤여야 하나 next_event 없음 |

#### T-024 알림 파이프라인 (웹 푸시)

| DoD 항목 | 구현 위치 | 화면 진입 경로 | 테스트 | 상태 | 비고 |
|---|---|---|---|---|---|
| push_tokens·notification_prefs·notifications 스키마 | `supabase/migrations/0025_notifications.sql` | 해당 없음 | `supabase/tests/0025_notifications.test.sql` | 완료 | |
| SW 푸시 수신·탭 시 deeplink | `apps/mobile/public/sw.js` | 해당 없음(브라우저 SW) | 없음 | 완료 | push·notificationclick |
| `PushRegistrar` 웹 구현 | `lib/platform/pushRegistrar.web.ts` | 알림 설정에서 등록 | `NotificationSettingsScreen.test.tsx` | 완료 | `/sw.js` 등록 |
| Edge `push-dispatch`(VAPID·방해금지·묶음·410삭제) | `supabase/functions/push-dispatch/*`; 이연은 `enqueue_notification` | 해당 없음 | `push-dispatch/*.test.ts`; `0025`·`0040` pgTAP | 완료 | 방해금지는 DB 이연 |
| pg_cron 1분 | `0030_push_dispatch_cron.sql`; `0047_ensure_push_dispatch_schedule.sql` | 해당 없음 | `0030`·`0047` tests | 부분 | 코드 있음; vault/확장 없으면 no-op |
| 앱 안 알림함 SCR-501 | `NotificationsInboxScreen.tsx`; `app/notifications/index.tsx` | TopBar 알림 / 클럽 탭 → 알림함 | `notifications/__tests__/api.test.ts` | 완료 | |
| 설정 SCR-505 | `NotificationSettingsScreen.tsx`; `app/notifications/settings.tsx` | 클럽 탭 → 알림 설정 | `NotificationSettingsScreen.test.tsx` | 완료 | 토글 6키만 |
| 운영진용 '알림 받는 회원 수' | `count_push_subscribers`; 설정 화면 표시 | 알림 설정 | api 테스트 | 부분 | 역할 게이트 없이 수치만 |
| 02 §6 키 전부 연결 | 일부 enqueue: `0025`/`0028`/`0026`/`0043`/`0048` | 설정 토글 6개 | `0028_event_notification_hooks.test.sql` 등 | 부분 | join/level/comment/storage 등 미연결 |

#### T-025 회비 장부

| DoD 항목 | 구현 위치 | 화면 진입 경로 | 테스트 | 상태 | 비고 |
|---|---|---|---|---|---|
| dues_items·dues_payments | `supabase/migrations/0026_dues.sql` | 해당 없음 | `supabase/tests/0026_dues.test.sql` | 완료 | |
| 납부 체크 | `DuesScreen.tsx`; `set_dues_payment` | 클럽 탭 → 회비 `/dues` → 항목 | `dues/__tests__/api.test.ts`; `0026` | 완료 | 운영진 payments 목록 |
| 미납 리마인드 푸시 | `send_dues_reminders` → `dues.reminder` | 회비 상세 → 리마인드 | `0026_dues.test.sql` | 완료 | |
| 회원은 본인 현황만 | `list_club_dues` payments=null for member | `/dues` | `0026_dues.test.sql` | 부분 | RPC OK; 생성 폼은 회원에게도 노출 |

#### T-028 찬조 내역

| DoD 항목 | 구현 위치 | 화면 진입 경로 | 테스트 | 상태 | 비고 |
|---|---|---|---|---|---|
| sponsorships(RLS P13) | `supabase/migrations/0027_sponsorships.sql` | 해당 없음 | `supabase/tests/0027_sponsorships.test.sql` | 완료 | |
| 등록 | `SponsorshipsScreen.tsx`; `add_sponsorship` | 클럽 탭 → 찬조 `/sponsorships` | `sponsorships/__tests__/api.test.ts` | 완료 | |
| 수정 | `updateSponsorship` api만 | – | api 테스트에 호출 있음 | 부분 | 화면 수정 UI 없음 |
| 삭제 | `deleteSponsorship`; 화면 버튼 | `/sponsorships` | `0027`; api.test | 완료 | 운영진 |
| 회원별·연도별 합계 | RPC `sponsorship_summary` | – (UI 미표시) | `0027` | 부분 | 연도 필터·API만, by_member UI 없음 |
| 공개 범위 | 생성 시 admins/members 토글 | `/sponsorships` | `0027` | 완료 | |
| 회비와 재정 요약 | `club_finance_summary`; 화면 상단 | `/sponsorships` | `0027` | 완료 | |
| 엑셀 내보내기 | `sponsorshipsToCsv` + `Share.share` | `/sponsorships` → 내보내기 | `api.test.ts` | 부분 | CSV 공유, xlsx 아님 |
| 시상 상품 연결(T-047 이후 활성) | `award_type_id` nullable 자리 | 해당 없음 | – | 완료 | 스키마 자리만(의도적) |

#### T-026 카톡 공유 카드(일정)

| DoD 항목 | 구현 위치 | 화면 진입 경로 | 테스트 | 상태 | 비고 |
|---|---|---|---|---|---|
| 일정 공유 → 카카오 공유(웹 OG) | – (`apps/web` 없음, EventDetail 공유 없음, T-081 OG 미착수) | – | 없음 | 누락 | 선행 T-081 미구현 |

---

### M3. 족구

#### T-030 core: 족구 Elo

| DoD 항목 | 구현 위치 | 화면 진입 경로 | 테스트 | 상태 | 비고 |
|---|---|---|---|---|---|
| `rating/elo.ts` 팀 평균 | `packages/core/src/rating/elo.ts` | 해당 없음 | `packages/core/src/rating/elo.test.ts` | 완료 | `teamAverage` |
| K=40/24 (`games<10`) | `packages/core/src/rating/elo.ts` | 해당 없음 | `packages/core/src/rating/elo.test.ts` | 완료 | TC-CORE-ELO-04·05 |
| 세트 가중(margin) 옵션 | `packages/core/src/rating/elo.ts` | 해당 없음 | `packages/core/src/rating/elo.test.ts` | 완료 | TC-CORE-ELO-06·07 |
| 문서 §5.2 테스트 벡터 4개 | `packages/core/src/rating/elo.test.ts` | 해당 없음 | `packages/core/src/rating/elo.test.ts` | 완료 | +12.0/+5.8/+18.2/+20.0 |
| 경계값 테스트 | `packages/core/src/rating/elo.test.ts` | 해당 없음 | `packages/core/src/rating/elo.test.ts` | 완료 | E·반올림·혼합 평균 |


---

#### T-031 core: 자동 편짜기

| DoD 항목 | 구현 위치 | 화면 진입 경로 | 테스트 | 상태 | 비고 |
|---|---|---|---|---|---|
| `teams/balance.ts` 스네이크→1:1 교환 | `packages/core/src/teams/balance.ts` | 해당 없음 | `packages/core/src/teams/balance.test.ts` | 완료 | `snakeSeed`+교환 |
| 최근 같은 팀 패널티 | `packages/core/src/teams/balance.ts` | 해당 없음 | `packages/core/src/teams/balance.test.ts` | 완료 | TC-CORE-BAL-07 |
| 같은/다른 팀 고정 조건 | `packages/core/src/teams/balance.ts` | 해당 없음 | `packages/core/src/teams/balance.test.ts` | 완료 | same/diff·충돌 |
| 시드 재현성 | `packages/core/src/teams/balance.ts` | 해당 없음 | `packages/core/src/teams/balance.test.ts` | 완료 | TC-CORE-BAL-02 |
| 배치 중=클럽 평균 | `packages/core/src/teams/balance.ts` | 해당 없음 | `packages/core/src/teams/balance.test.ts` | 완료 | TC-CORE-BAL-08 |
| 테스트: 시드 고정 결과 | `packages/core/src/teams/balance.test.ts` | 해당 없음 | `packages/core/src/teams/balance.test.ts` | 완료 | BAL-01·02 |
| 테스트: 고정 조건 위반 0 | `packages/core/src/teams/balance.test.ts` | 해당 없음 | `packages/core/src/teams/balance.test.ts` | 완료 | BAL-04·05 |
| 테스트: 팀 수 2~4 | `packages/core/src/teams/balance.test.ts` | 해당 없음 | `packages/core/src/teams/balance.test.ts` | 완료 | 2·3·4팀 케이스 |


---

#### T-032 경기·레이팅 스키마

| DoD 항목 | 구현 위치 | 화면 진입 경로 | 테스트 | 상태 | 비고 |
|---|---|---|---|---|---|
| matches 스키마 마이그레이션 | `supabase/migrations/0041_matches.sql` | 해당 없음 | `supabase/tests/0041_matches.test.sql` | 완료 | 백로그 0003→0041 |
| `team_sheets`·`team_slots`·`can_make_teams` | `supabase/migrations/0041_matches.sql` | 해당 없음 | `supabase/tests/0041_matches.test.sql` | 완료 | RPC·정책 포함 |
| matches·participants·jokgu_sets·confirmations·disputes·seasons·ratings | `supabase/migrations/0041_matches.sql` | 해당 없음 | `supabase/tests/0041_matches.test.sql` | 완료 | `match_*` 테이블명 |
| `apply_match_rating`·`rebuild_ratings` | `supabase/migrations/0041_matches.sql` | 해당 없음 | `supabase/tests/0041_matches.test.sql` | 완료 | service_role만 EXECUTE |
| 확정 트리거(레이팅 반영) | `supabase/migrations/0041_matches.sql` | 해당 없음 | `supabase/tests/0041_matches.test.sql` | 완료 | `matches_on_confirmed_*` |
| pgTAP: 편짜기 정책 3×3 매트릭스 | `supabase/tests/0041_matches.test.sql` | 해당 없음 | `supabase/tests/0041_matches.test.sql` | 부분 | 샘플 조합(전수 아님) |
| pgTAP: 서버 전용 쓰기 거부 | `supabase/migrations/0041_matches.sql`, `supabase/tests/0041_matches.test.sql` | 해당 없음 | `supabase/tests/0041_matches.test.sql` | 부분 | ratings insert만·events 미검증 |
| pgTAP: 재계산 결과 일치 | `supabase/tests/0041_matches.test.sql` | 해당 없음 | `supabase/tests/0041_matches.test.sql` | 완료 | rebuild 후 값·행수 |


---

#### T-033 편짜기 화면

| DoD 항목 | 구현 위치 | 화면 진입 경로 | 테스트 | 상태 | 비고 |
|---|---|---|---|---|---|
| 자동/수동/드래프트 세그먼트 | `apps/mobile/src/features/teams/screens/TeamsScreen.tsx` | 일정 목록/상세 → 편짜기 `/event/[id]/teams` | `apps/mobile/src/features/teams/__tests__/api.test.ts` | 부분 | 드래프트 UX 없음 |
| 드래그 배정 | – | 일정 상세 → 편짜기 | 없음 | 누락 | 탭만(감사 §2.4 확인) |
| 탭 배정 | `apps/mobile/src/features/teams/screens/TeamsScreen.tsx` | 일정 상세 → 편짜기 | 없음 | 완료 | 선택 후 팀 버튼 |
| 팀 평균·차이 표시 | `apps/mobile/src/features/teams/screens/TeamsScreen.tsx` | 일정 상세 → 편짜기 | 없음 | 부분 | 전원 rating=1500 하드코딩 |
| 50점 이상 경고 | `apps/mobile/src/features/teams/screens/TeamsScreen.tsx` | 일정 상세 → 편짜기 | 없음 | 완료 | `spread>=50` warn |
| Edge `teams-balance` | `supabase/functions/teams-balance/index.ts`, `apps/mobile/src/features/teams/api.ts` | 편짜기 → 자동 모드 | `supabase/functions/teams-balance/teams-balance.test.ts` | 완료 | 화면 invoke 연결 |
| `save_team_sheet` 낙관적 잠금·충돌 UI | `apps/mobile/src/features/teams/api.ts`, `TeamsScreen.tsx` | 편짜기 → 확정 | `apps/mobile/src/features/teams/__tests__/api.test.ts`, `0041_matches.test.sql` | 완료 | CONFLICT_VERSION 배너 |
| Presence 표시 | `TeamsScreen.tsx` (`presence=[]`) | 일정 상세 → 편짜기 | 없음 | 누락 | 상태만·구독 없음 |
| 확정 → 카톡 공유(팀 명단) | `TeamsScreen.tsx`, `locales/*/common.json` | 편짜기 → 확정 공유 | 없음 | 부분 | `Share.share`·제목·차이만 |

**추가 갭(감사·코드):** 고정 조건 UI 없음(골프 Groups에만). 골프 일정에도 편짜기 링크 노출(`EventDetailScreen`).


---

#### T-034 족구 경기 입력

| DoD 항목 | 구현 위치 | 화면 진입 경로 | 테스트 | 상태 | 비고 |
|---|---|---|---|---|---|
| 편성(팀 시트) 불러오기 | – (`JokguInputScreen`은 `side1/side2` 쿼리만) | 기록 탭 → 경기 기록하기 `/match/new/jokgu` | 없음 | 누락 | 기록 탭은 파라미터 없이 push |
| 세트 스테퍼 | `apps/mobile/src/features/matches/screens/JokguInputScreen.tsx` | 기록 탭 → 족구 입력 | 없음 | 부분 | a11y가 `-`/`+`(§2.3) |
| core `sports/jokgu` 검증 | `packages/core/src/sports/jokgu.ts` | 해당 없음 | `packages/core/src/sports/jokgu.test.ts` | 완료 | TC-CORE-JK |
| 클럽 세트 규칙·듀스 사용(화면) | `JokguInputScreen.tsx` L35 | 기록 탭 → 족구 입력 | 없음 | 누락 | `{15,2,17}` 하드코딩 |
| RPC 클럽 규칙 검증 | `supabase/migrations/0042_submit_jokgu_match.sql` | 해당 없음 | `supabase/tests/0042_submit_jokgu_match.test.sql` | 완료 | settings에서 읽음 |
| `submit_jokgu_match` 운영진 즉시 확정 | `0042_submit_jokgu_match.sql`, `matches/api.ts` | 기록 탭 → 저장 | `0042_submit_jokgu_match.test.sql` | 완료 | TC-DB-MT-03 |
| 오프라인 저장(outbox) | – | 해당 없음 | 없음 | 누락 | submit이 outbox 미경유 |

**추가 갭(감사 §2.3):** 팀 선택 단계·팀 카드·결과요약 CTA·규칙 진입 없음. side 없으면 빈 팀으로 저장 시도.


---

#### T-035 확인·이의제기·자동 확정

| DoD 항목 | 구현 위치 | 화면 진입 경로 | 테스트 | 상태 | 비고 |
|---|---|---|---|---|---|
| 기록 탭 확인 요청함 | `apps/mobile/src/features/record/screens/RecordScreen.tsx` | 기록 탭 `/(tabs)/record` | 없음 | 완료 | 확인·이의 CTA |
| `confirm_match` | `0043_confirm_dispute_auto_confirm.sql`, `matches/api.ts`, Record/MatchDetail | 기록 → 결과 맞아요 / 상세 | `0043_confirm_dispute_auto_confirm.test.sql` | 완료 | TC-DB-MT-01 |
| `dispute_match` | 동상 + `MatchDetailScreen.tsx` | 기록 → 이의제기 → 상세 사유 | `0043_confirm_dispute_auto_confirm.test.sql` | 완료 | 사유 입력 후 RPC |
| `resolve_dispute` | `DisputeResolveScreen.tsx`, `matches/api.ts` | 상세(이의) → `/match/[id]/dispute` | `0043_confirm_dispute_auto_confirm.test.sql` | 완료 | 운영진 판정 UI |
| pg_cron `auto_confirm_matches` | `0043_confirm_dispute_auto_confirm.sql` | 해당 없음 | `0043_confirm_dispute_auto_confirm.test.sql` | 완료 | cron.schedule+함수 |
| 확인 요청 푸시 | `0043` `submit_jokgu_match` enqueue | 해당 없음(백그라운드) | 없음 | 부분 | 코드만·알림 assert 없음 |
| 확정 시 실력 점수 반영 | `0041` 트리거 + `apply_match_rating` | 해당 없음 | `0042`·`0043` tests | 완료 | rating_events 검증 |


---

#### T-036 랭킹·개인 기록

| DoD 항목 | 구현 위치 | 화면 진입 경로 | 테스트 | 상태 | 비고 |
|---|---|---|---|---|---|
| `get_leaderboard` 배치 중 표시 | `0044_leaderboard_stats.sql`, `RankScreen.tsx`, `rank/api.ts` | 랭킹 탭 `/(tabs)/rank` | `0044_leaderboard_stats.test.sql`, `rank/__tests__/api.test.ts` | 완료 | provisional 문구 |
| 내 순위 카드 | `apps/mobile/src/features/rank/screens/RankScreen.tsx` | 랭킹 탭 | `rank/__tests__/api.test.ts` | 완료 | LevelAvatar+내 줄 |
| `get_member_stats` 추이 그래프 | `MemberStatsScreen.tsx`, `0044` | 랭킹 → 행/내카드 → `/rank/member/[id]` | `0044_leaderboard_stats.test.sql` | 부분 | 텍스트 시리즈(차트 없음) |
| 승률 표시 | `MemberStatsScreen.tsx` | 랭킹 → 회원 기록 | `0044_leaderboard_stats.test.sql` | 완료 | win_rate |
| 베스트 파트너 | `MemberStatsScreen.tsx` | 랭킹 → 회원 기록 | `0044_leaderboard_stats.test.sql` | 완료 | best_partner |
| 계산 방식 설명 화면 | `HowItWorksScreen.tsx`, `app/rank/how-it-works.tsx` | 랭킹 → 하단 링크 | 없음 | 완료 | SCR-302 |
| 홈 Top3 블록 | `HomeScreen.tsx` | 홈 탭 → Top3 / 랭킹 버튼 | 없음 | 완료 | ranking_top3 |


---

#### T-037 시즌

| DoD 항목 | 구현 위치 | 화면 진입 경로 | 테스트 | 상태 | 비고 |
|---|---|---|---|---|---|
| 시즌 생성(기본 6개월) | `0045_seasons.sql`, `SeasonsScreen.tsx`, `rank/api.ts` | 랭킹 → 시즌 `/rank/seasons` | `0045_seasons.test.sql` | 완료 | `season_months` 기본 6 |
| 종료 시 순위 박제·시즌 배지 | `0045_seasons.sql`, `SeasonsScreen.tsx` | 시즌 → 종료(운영진) | `0045_seasons.test.sql` | 부분 | `final_standings.badge` 메타만 |
| 시즌 필터 UI | `RankScreen.tsx`, `SeasonsScreen.tsx` | 랭킹 세그먼트 / 종료시즌 탭 | `0045_seasons.test.sql` | 부분 | `?season=` 무시·열린시즌만 |


---

#### T-038 확정 경기 수정

| DoD 항목 | 구현 위치 | 화면 진입 경로 | 테스트 | 상태 | 비고 |
|---|---|---|---|---|---|
| `edit_confirmed_match` | `0046_edit_void_match.sql`, `MatchDetailScreen.tsx`, `matches/api.ts` | 기록 → 확정 경기 상세 → 수정 | `0046_edit_void_match.test.sql` | 완료 | 운영진·2세트 폼 |
| `void_match` | 동상 | 기록 → 확정 상세 → 무효 | `0046_edit_void_match.test.sql` | 완료 | 사유 필수 |
| 운영진·감사 로그 | `0046_edit_void_match.sql` | 해당 없음 | `0046_edit_void_match.test.sql` | 완료 | audit_logs |
| `rebuild_ratings` 호출 | `0046_edit_void_match.sql` | 해당 없음 | `0046_edit_void_match.test.sql` | 완료 | void 후 events 0 |

---

### M4. 골프

#### T-040 core: 클럽 핸디캡

| DoD 항목 | 구현 위치 | 화면 진입 경로 | 테스트 | 상태 | 비고 |
|---|---|---|---|---|---|
| 차이값(`roundDifferential`) | `packages/core/src/rating/handicap.ts` | 해당 없음 | `packages/core/src/rating/handicap.test.ts` | 완료 | WHS·파차 모두 커버 |
| 9홀 합산 | `packages/core/src/rating/handicap.ts` (`combineNineHoleDifferentials`) | 해당 없음 | `packages/core/src/rating/handicap.test.ts` (HCP-08·09) | 완료 | 홀수 9홀 대기 |
| WHS 소수 라운드 표 | `packages/core/src/rating/handicap.ts` (`whsSelection`) | 해당 없음 | `packages/core/src/rating/handicap.test.ts` (HCP-13) | 완료 | n=3~20 경계 |
| 스크린·필드 분리 | `packages/core/src/rating/handicap.ts` (`computeClubHandicap`) | 해당 없음 | `packages/core/src/rating/handicap.test.ts` (HCP-10) | 완료 | kind별 독립 |
| 로컬룰 라운드 제외 옵션 | `packages/core/src/rating/handicap.ts` (`usesLocalRules`) | 해당 없음 | `packages/core/src/rating/handicap.test.ts` (HCP-11) | 완료 | `usedLocalRules` 필터 |
| 표의 모든 구간 테스트 | – | 해당 없음 | `packages/core/src/rating/handicap.test.ts` (HCP-01~13) | 완료 | 표 전 구간 assert |

#### T-041 골프 스키마·함수

| DoD 항목 | 구현 위치 | 화면 진입 경로 | 테스트 | 상태 | 비고 |
|---|---|---|---|---|---|
| `golf_rounds`·`golf_scores` 스키마 | `supabase/migrations/0048_golf.sql` | 해당 없음 | `supabase/tests/0048_golf.test.sql` | 완료 | 문서명 `0004`→실제 `0048` |
| `recompute_handicap` | `supabase/migrations/0048_golf.sql` | 해당 없음 | `supabase/tests/0048_golf.test.sql` (간접) | 부분 | 직접 RPC 호출 테스트 없음 |
| `submit_golf_round` | `supabase/migrations/0048_golf.sql` | 해당 없음 | `supabase/tests/0048_golf.test.sql` | 완료 | 확정·멱등·pending |
| pgTAP (스키마·함수) | – | 해당 없음 | `supabase/tests/0048_golf.test.sql` | 부분 | plan(8), recompute 직접 검증 없음 |

#### T-042 골프 라운드 입력

| DoD 항목 | 구현 위치 | 화면 진입 경로 | 테스트 | 상태 | 비고 |
|---|---|---|---|---|---|
| 스크린/필드 세그먼트 | `apps/mobile/src/features/matches/screens/GolfInputScreen.tsx` | 기록 탭 → 경기 기록하기 → `/match/new/golf` | `apps/mobile/src/features/matches/__tests__/api.test.ts` | 완료 | §5.7 구조 일치 |
| 최근 코스 칩 | `GolfInputScreen.tsx` + `keyValueStore` | 동일 | 없음 | 완료 | 최근 5개 로컬 저장 |
| 18/9홀·파 | `GolfInputScreen.tsx` | 동일 | 없음 | 완료 | 홀 전환 시 기본 파 |
| 동반자(최근 순) | `GolfInputScreen.tsx` | 동일 | 없음 | 완료 | recent companions 우선 |
| 숫자 패드 | `GolfInputScreen.tsx` (`PAD_KEYS`) | 동일 | 없음 | 완료 | 자체 3×4 패드 |
| 홀별 입력 펼침 | `GolfInputScreen.tsx` | 동일 | 없음 | 완료 | pad `hole` 토글 |
| 로컬룰 체크(멀리건) | `GolfInputScreen.tsx` | 동일 | 없음 | 부분 | 항상 표시(로컬룰 조건부 아님) |
| 동반자 확인 | `submit_golf_round` + `RecordScreen.tsx` `confirmMatch` | 기록 탭 → 확인 요청 → 결과 맞아요 | `supabase/tests/0048_golf.test.sql`; `matches/__tests__/api.test.ts` | 완료 | pending→확인 |

#### T-043 골프 조편성

| DoD 항목 | 구현 위치 | 화면 진입 경로 | 테스트 | 상태 | 비고 |
|---|---|---|---|---|---|
| 자동(조별 평균 핸디 균형, core balance) | `packages/core/src/teams/balance.ts`; `GroupsScreen.tsx`; Edge 경유 | 클럽 → 일정 → 상세 → 조편성 `/event/[id]/groups` | `packages/core/src/teams/balance.test.ts` | 부분 | 화면이 전원 핸디 24 고정(`GroupsScreen.tsx` L72) → 실제 핸디 미반영 |
| 고정 조건 4종(함께·분리·조 고정·조장) | `balance.ts`; `GroupsScreen.tsx` (`same`/`diff`/`form_team`/`captain`) | 동일 | `balance.test.ts` (GRP) | 완료 | UI 추가 버튼 있음 |
| `CONSTRAINT_CONFLICT` 안내 | `ConstraintConflictError`; `GroupsScreen.tsx` Banner | 동일 | `balance.test.ts`; `groups-balance.test.ts` | 완료 | i18n `groups.constraintConflict` |
| 저장된 조건 불러오기 | `0049_saved_group_constraints.sql`; `teams/api.ts`; `GroupsScreen.tsx` presets | 동일 | `supabase/tests/0049_saved_group_constraints.test.sql` | 완료 | 칩으로 applyPreset |
| 조 인원 2~4명·조 수 지정 | Edge `group_size` 2~4; UI는 `group_size: 4` 고정 | 동일 | Edge 테스트만 | 부분 | 조 수·인원 UI 없음 |
| Edge `groups-balance` | `supabase/functions/groups-balance/index.ts` | 동일(자동 모드) | `supabase/functions/groups-balance/groups-balance.test.ts` | 완료 | Deno smoke |
| 수동 조정 | `GroupsScreen.tsx` (`assignTo`) | 동일 | `apps/mobile/src/features/teams/__tests__/api.test.ts` | 완료 | 탭 배정(드래그 없음) |
| 카톡 공유 | `GroupsScreen.tsx` `Share.share` | 동일(확정 후) | 없음 | 부분 | 한 줄만(명단·조장 없음) |
| core 테스트: 조건 위반 0·평균 차 최소 | – | 해당 없음 | `packages/core/src/teams/balance.test.ts` (TC-CORE-GRP-*) | 완료 | 감사 §2.5 핵심 |
| (감사) 조별 명단·조장·티타임 공유문 | – | – | 없음 | 누락 | shareMessage 한 줄 |
| (감사) 카톡 공유 이미지 카드 | – | – | 없음 | 누락 | FR-B15 카드 없음 |
| (감사) 조별 티타임·시작 코스 필드 | – | – | 없음 | 누락 | 스키마·UI 없음 |
| (감사) 회원 «내 조» 화면 | – | – | 없음 | 누락 | 확정 조 조회 UI 없음 |
| (감사) 웹 공유 미지원 시 복사 | – | – | 없음 | 누락 | Clipboard 대체 없음 |

#### T-044 월례회

| DoD 항목 | 구현 위치 | 화면 진입 경로 | 테스트 | 상태 | 비고 |
|---|---|---|---|---|---|
| 일정 유형 월례회 | DB `events.kind`; 시드만. `EventEditorScreen.tsx`는 `kind:'regular'` 고정 | 월례회 생성 불가로 사실상 진입 불가 | 없음 | 누락 | 감사 §2.2·2.7 확인 |
| 운영진 일괄 입력(표) | `BulkResultsScreen.tsx`; `0050_monthly_meeting.sql` | 월례회 생성 불가로 사실상 진입 불가 (`/event/[id]/bulk-results`) | `supabase/tests/0050_monthly_meeting.test.sql`; `tournament/__tests__/api.test.ts` | 부분 | 함수 존재 검사 수준 |
| 그로스/네트 순위(스냅샷) | `TournamentStandingsScreen.tsx`; `0052`가 standings 스냅샷 조인 | 월례회 생성 불가로 사실상 진입 불가 (`/tournament/[id]`) | `0050`·`tournament/__tests__/api.test.ts` | 부분 | 스냅샷 로직은 0052에 있음 |
| 결과 공유 카드 | `TournamentStandingsScreen.tsx` `Share.share` 텍스트 | 월례회 생성 불가로 사실상 진입 불가 | 없음 | 부분 | 이미지 카드 TODO(T-052) |
| 명예의 전당 반영 | `0050`/`TournamentStandingsScreen` TODO | – | 없음 | 누락 | T-052로 미룸 |

#### T-045 골프 통계·랭킹

| DoD 항목 | 구현 위치 | 화면 진입 경로 | 테스트 | 상태 | 비고 |
|---|---|---|---|---|---|
| 랭킹 스크린/필드 토글 | `RankScreen.tsx`; `0051_golf_rank_stats.sql` | 랭킹 탭 `/(tabs)/rank` | `rank/__tests__/api.test.ts`; `supabase/tests/0051_golf_rank_stats.test.sql` | 완료 | golf 클럽만 세그먼트 |
| 평균 타수 | `MemberStatsScreen.tsx`; `get_member_stats` | 랭킹 → 내 순위/회원 `/rank/member/[id]` | `0051_golf_rank_stats.test.sql`; `rank/__tests__/api.test.ts` | 완료 | `avg_gross` |
| 베스트 | 동일 | 동일 | 동일 | 완료 | `best_gross` |
| 최근 5라운드 | `0051` `limit 5`; `MemberStatsScreen.tsx` | 동일 | 동일 | 완료 | `recent_rounds` |

#### T-046 조건별 핸디 정책

| DoD 항목 | 구현 위치 | 화면 진입 경로 | 테스트 | 상태 | 비고 |
|---|---|---|---|---|---|
| `handicap_policies` 테이블 | `supabase/migrations/0052_handicap_policies.sql` | 해당 없음 | `supabase/tests/0052_handicap_policies.test.sql` 등 | 완료 | RLS·grant 포함 |
| `member_fixed_handicaps` | `0052_handicap_policies.sql` | 해당 없음 | `0052_*.test.sql` | 완료 | composite merge |
| `handicap_snapshots` | `0052_handicap_policies.sql` | 해당 없음 | `0052_handicap_freeze_guards.test.sql` | 완료 | freeze RPC |
| core `handicap/policy.ts`+벡터 | `packages/core/src/handicap/policy.ts`; `fixtures/handicap-policy.json` | 해당 없음 | `packages/core/src/handicap/policy.test.ts` (HP-01~09) | 완료 | 기준·가산·상하한·나이 |
| 정책 편집 화면 | `HandicapPolicyScreen.tsx`; `app/club/handicap-policy.tsx` | 클럽 탭 → 핸디 정책 | 없음 | 부분 | combine·나이·rules JSON만 |
| 대회 핸디 미리보기·수동(사유)·고정 | `TournamentHandicapsScreen.tsx` | 월례회 생성 불가로 사실상 진입 불가 | `0052_handicap_freeze_guards.test.sql` | 부분 | 라우트·UI는 있음 |
| 순위표 적용 근거 표시 | `TournamentStandingsScreen.tsx` `handicapSource` | 월례회 생성 불가로 사실상 진입 불가 | 없음 | 부분 | metric 키만, applied null |
| 월례회 네트=스냅샷 기준 | `0052` `get_tournament_standings` 재정의 | 해당 없음 | `0052` 계열 | 완료 | `hs.final_value` 우선 |

#### T-047 시상·중복 수상 방지

| DoD 항목 | 구현 위치 | 화면 진입 경로 | 테스트 | 상태 | 비고 |
|---|---|---|---|---|---|
| `award_types`·`award_grants` | `supabase/migrations/0053_awards.sql` | 해당 없음 | `supabase/tests/0053_awards*.sql` | 완료 | status에 revoked 열만 |
| core `awards/assign.ts`+테스트 | `packages/core/src/awards/assign.ts`; `fixtures/awards-assign.json` | 해당 없음 | `packages/core/src/awards/assign.test.ts` (AW-01~08) | 완료 | 우선·쿨다운·묶음·연간 |
| 시상 항목 관리 | `AwardTypesScreen.tsx`; `app/club/awards.tsx` | 클럽 탭 → 시상 항목 | 없음 | 완료 | upsert RPC |
| 시상 미리보기·확정(수동 사유) | `TournamentAwardsScreen.tsx`; `confirm_awards` | 월례회 생성 불가로 사실상 진입 불가 | `0053_awards_confirm_guards.test.sql` | 부분 | 사유 없는 수동 거부 pgTAP |
| 수상 이력·다음 수상 가능일 | `AwardHistoryScreen.tsx`; `get_award_history` | 클럽 탭 → 수상 이력 `/awards/history` | `0053_awards.test.sql` | 완료 | `next_eligible_at` 표시 |
| 명예의 전당·피드 연동 | `0053` TODO(T-050 이후) | – | 없음 | 누락 | feed_items 미연동 |

#### T-048 시상 취소(revoke_award)

| DoD 항목 | 구현 위치 | 화면 진입 경로 | 테스트 | 상태 | 비고 |
|---|---|---|---|---|---|
| RPC `revoke_award(grant_id, reason)` | – (문서 `docs/05_API.md`만) | 해당 없음 | 없음 | 누락 | 마이그레이션·함수 전무 |
| 운영진만·`revoked`+감사·멱등 | – | 해당 없음 | 없음 | 누락 | grants에 status 값만 존재 |
| 앱 수상 이력 취소 UI | – (`AwardHistoryScreen` 내보내기만) | – | 없음 | 누락 | 취소 버튼 없음 |
| pgTAP(비운영진·사유·감사) | – | 해당 없음 | 없음 | 누락 | T-048 전용 테스트 없음 |

# 07. 개발 백로그

- 기준: `01_PRD.md` v0.4, `02_IA_USER_FLOWS.md` v0.2, `03~06`
- 사용법: **티켓 하나 = Cursor 작업 하나 = PR 하나.** 위에서부터 순서대로 진행한다. `선행` 칸의 티켓이 머지된 뒤 시작한다.
- 테스트: 각 티켓의 테스트는 같은 PR에 포함한다. Codex는 PR마다 ① 테스트 보강 ② DoD 검증 ③ 회귀 실행을 맡는다 (`08_TEST_PLAN.md`에서 상세화).
- 우선순위: P0 = 파일럿 필수, P1 = 파일럿 중 추가, P2 = 정식 출시 이후
- **목업 반영**: 목업이 있는 화면(SCR-101·102·106·201·202·203·205·301·411·420)의 티켓은 `docs/design/mockups/IMPLEMENTATION_GUIDE.md`를 따르고, 6장 체크리스트를 PR에 포함해야 완료다. 화면별 대응 티켓은 가이드 1장 표 참고.
- **출시 형태 (PRD 4.0·4.3, ADR-07)**: 파일럿은 **웹앱(PWA)** 으로 배포한다. 모든 티켓은 웹에서 동작해야 완료다. 네이티브 전용 작업은 M10(2차)으로 모았다. 플랫폼별 차이는 `src/lib/platform/` 어댑터에서만 처리한다.

---

## 0. 시작 전 준비 (사람이 할 일)
| # | 항목 | 필요한 티켓 |
|---|---|---|
| 1 | GitHub 저장소 `kjoolim/clubuptree` | T-001 |
| 2 | Supabase 조직 + `clubuptree-stg`, `clubuptree-prd` 프로젝트 | T-004 |
| 3 | Expo 계정 (EAS) — 2차 네이티브 빌드용 | T-100 |
| 4 | Kakao Developers 앱. 웹 로그인: [앱] > [플랫폼 키] > [REST API 키]에서 리다이렉트 URI 등록·클라이언트 시크릿 발급 → Edge secrets `KAKAO_REST_API_KEY`·`KAKAO_CLIENT_SECRET`·`KAKAO_REDIRECT_URIS` (03 §5.1). 2차 네이티브: 네이티브 앱 키, 플랫폼(iOS 번들 ID·Android 패키지명·키 해시) | T-010, T-012 |
| 5 | Apple 개발자 계정 — 웹 'Apple로 로그인'과 2차 iOS 출시에 필요. 파일럿은 카카오·Google·이메일로 먼저 시작 가능 | T-010(Apple 로그인), T-100 |
| 6 | Google Cloud OAuth 클라이언트(웹) / Google Play 개발자 계정(2차) | T-010 / T-100 |
| 7 | 도메인 (예: clubuptree.app) + 웹 호스팅(Vercel/Cloudflare Pages). `<도메인>` = 소개 사이트, `app.<도메인>` = 웹앱 | T-080, T-093 |
| 8 | Cloudflare 계정 + R2 버킷 (`media-stg`, `media-prd`) | T-070 |
| 9 | Sentry 프로젝트 2개 (mobile, web) | T-008 |
| 10 | 웹 푸시 VAPID 키 쌍 (생성만 하면 됨) / RevenueCat은 2차 | T-024 / T-074 |

번들 ID 제안: iOS `app.clubuptree.mobile`, Android `app.clubuptree.mobile`

---

## 마일스톤 개요
| 마일스톤 | 주차 | 목표 | 데모 기준 |
|---|---|---|---|
| M0 기반 | 1주 | 저장소·앱·DB·CI 뼈대 | 빈 4탭 웹앱이 `app.<도메인>` 미리보기 주소에 뜨고 CI 통과 |
| M1 계정·클럽·가입 | 1~2주 | 로그인, 클럽 생성, 카톡 초대, 가입 | 카톡 링크로 다른 폰에서 가입 완료 |
| M2 일정·소통 | 2주 | 일정·참석·출석·공지·푸시 | 일정 생성 → 푸시 → 참석 응답 실시간 반영 |
| M3 족구 | 3주 | 편짜기·경기 입력·확인·랭킹 | 정모 1회분을 앱으로 진행 |
| M4 골프 | 3~4주 | 라운드 입력·핸디캡·조편성·월례회 | 스크린 라운드 기록 → 핸디캡 표시 |
| M5 성장 | 4주 | XP·레벨·배지·피드 | 출석·경기로 레벨업 |
| M6 규칙·회칙·홈 | 4주 | 룰북·로컬룰·회칙·홈 꾸미기 | "오비" 검색, 회칙 개정 투표 |
| M7 미디어 | 5주 | 사진 업로드·용량 한도 | 30장 업로드, 80% 알림 |
| M8 웹 | 4~5주 (병행) | 착지·정책·앱 링크 | 링크 → 앱 바로 열림 |
| M9 출시 준비 | 5~6주 | 계정 삭제·접근성·웹앱 배포·파일럿 시드 | `app.<도메인>` 링크를 두 동호회 단톡방에 공유 |
| M10 2차 네이티브 | 파일럿 후 | iOS·Android 스토어 출시 | 같은 코드로 스토어 앱, 네이티브 푸시 |

---

## M0. 기반

| ID | 제목 | 근거 | 완료 조건 (DoD) | 선행 | P |
|---|---|---|---|---|---|
| T-001 | 모노레포 뼈대 | 03 §3 | pnpm workspaces(`apps/*`, `packages/*`), `packages/config`(eslint·prettier·tsconfig strict), 루트 스크립트 `lint`·`typecheck`·`test`, `.editorconfig`, `.gitignore`, `.env.example` | – | P0 |
| T-002 | Expo 앱 생성 (웹 우선) | 03 §2·§15, 02 §1 | `apps/mobile`에 Expo Router 앱(웹 출력 `single`/SPA), `expo export -p web` 빌드, PWA 매니페스트·아이콘·테마색, 4탭(홈·기록·랭킹·클럽) 빈 화면, 상단 공통 바 자리, `docs/design/tokens.ts` → `src/ui/tokens.ts` 이동, Pretendard 웹폰트·앱 번들, 라이트·다크 `useTheme()`, `src/lib/platform/` 어댑터 폴더와 인터페이스. 모바일 Safari·Chrome·카톡 인앱 브라우저에서 표시 확인 | T-001 | P0 |
| T-003 | packages/core 뼈대 | 03 §3, 40-core | 폴더(rating, teams, gamification, media, rules, bylaws, sports, schemas), Vitest·커버리지 설정, 샘플 테스트 1개, 빌드 스크립트가 `supabase/functions/_shared/`로 복사 | T-001 | P0 |
| T-004 | Supabase 로컬 + 핵심 스키마 | 04 §1·2 | `supabase init`, 마이그레이션 `0001_core.sql`(타입, profiles, clubs, club_members, club_settings, invites, 권한 함수 `is_club_member`·`is_club_admin`·`can_invite`·`can_pay_for_club`, `club_directory` 뷰, RLS P1·P2·P3·P9), pgTAP: 다른 클럽 차단·운영진 쓰기·초대 권한 2종 | T-001 | P0 |
| T-005 | CI | AGENTS §4 | GitHub Actions: lint, typecheck, Vitest, Jest, `supabase start` + 마이그레이션 + pgTAP. PR 필수 체크로 지정 | T-002~T-004 | P0 |
| T-006 | 다국어 | 60-i18n | i18next + expo-localization, `ko`/`en` 네임스페이스, 누락 키 검사 스크립트(CI) | T-002 | P0 |
| T-007 | UI 기본 컴포넌트 | 06 §3, 목업 가이드 1·4장 | 10개 목업 전체를 기준으로 Button, Card, ListRow, Chip, Badge, SegmentedControl, Toggle, BottomActionBar, TabBar, TopBar, EmptyState, Skeleton, Banner, ProgressBar, LevelAvatar, ScoreStepper, NumberPad, RankRow를 만든다. 토큰 추가: `warningSoft`·`onWarningSoft`(라이트·다크, 대비 4.5:1), `text.tabLabel`(13/16). 컴포넌트 카탈로그 화면(`/dev/ui`, 개발 빌드 전용)에서 목업과 대조한 캡처를 PR에 첨부. 각 컴포넌트 Jest 테스트(역할·라벨·선택 상태), 라이트·다크 렌더 | T-002, T-006 | P0 |
| T-007a | 공통 상단 바·하단 탭 바 목업대로 (#73 리뷰, IMPLEMENTATION_GUIDE 1장 "하단 탭 바·상단 바") | SCR-101·201·301 공통 | 탭 아이콘을 목업 SVG 선 아이콘(홈·기록·랭킹·클럽)으로, 선택 탭은 채움+brand, 기록 탭 확인 요청 수 배지(접근성 "기록, 확인 요청 n건", 확인하면 바로 갱신). 상단 바 알림은 종 아이콘+새 알림 점, 클럽 전환 chevron. `react-native-svg` 추가, `LineIcon`을 목업 경로로. E2E: 족구 데모로 배지 1 → 확인 후 사라짐 | T-007, T-021b | P0 |
| T-008 | 환경·오류 추적 | 03 §10·11 | `app.config.ts`에서 환경별 Supabase URL/anon key, Sentry(mobile) 연결, 릴리스 태그 | T-002 | P0 |
| T-009 | 오프라인 아웃박스 | 03 §7·§15.2 | `src/lib/outbox`: `KeyValueStore` 어댑터(웹 IndexedDB, 네이티브 MMKV는 자리만), 순서 보장 전송, 멱등키, 재시도·실패 표시 훅, 오프라인 띠 컴포넌트. 단위 테스트(재전송·중복 무시, 가짜 저장소) | T-002 | P0 |

## M1. 계정·클럽·가입

| ID | 제목 | 근거 | 완료 조건 | 선행 | P |
|---|---|---|---|---|---|
| T-010 | 로그인·프로필 (웹) | FR-A00, SCR-001~004, 03 §15.2 | `AuthProvider` 웹 구현: 카카오·Google OAuth 리다이렉트, 이메일 OTP(필수), Apple(개발자 계정 준비되면), 카톡 인앱 브라우저에서 카카오 로그인 동작 확인, 첫 로그인 시 profiles 생성(카카오 닉네임·사진 자동), 언어 선택, 로그아웃, 세션 복원 | T-004, T-007 | P0 |
| T-010b | 내 정보·로그아웃 (2026-12-11 점검: 상단 프로필 아바타 onPress 없음, 로그아웃은 클럽 없을 때 시작 화면에만 있음) | FR-A00, SCR-502·505·506, 목업 Me | 상단 바 아바타 → `/me`. 프로필 카드(닉네임 수정, 레벨, 로그인 방법), 내 클럽 목록(역할 → SCR-426), 설정(알림 설정 기존 화면 연결, 화면 모드·글자 크기는 저장만 하고 적용은 T-092), 계정(로그아웃 → 확인 → 세션·푸시 구독 정리 후 /login, 계정 삭제는 T-090 전까지 '준비 중' 안내). E2E: 로그인 → 아바타 → 로그아웃 → 로그인 화면, 새로고침해도 로그아웃 유지 | T-010, T-007a | P0 |
| T-010c | 시작·로그인 화면 목업대로 (2026-12-11 점검: 로고 없음, 카카오 버튼이 브랜드 녹색, 시스템 다크 모드에서 빈 화면처럼 보임) | FR-A00, SCR-001~004, 목업 Login·Landing | 온보딩 3장 대신 로그인 한 화면(목업 Login): 로고, 랜딩과 같은 헤드라인, 카카오 버튼은 카카오 디자인 가이드(#FEE500, 공식 말풍선 심볼, 문구 '카카오로 시작하기'), Google 버튼은 Google 가이드, 이메일 인증번호, 약관 문구, '초대 링크를 받았어요'. 로그인 전 화면은 라이트 테마 고정(다크는 로그인 후 설정 따름). T-080 랜딩 전까지 `/`(로그아웃 상태)는 이 화면 | T-010b | P0 |
| T-010d | 이메일로 한 계정 (계정 연결) | FR-A34, 03 §5.1a, SCR-012a·012b·502, 목업 VerifyEmail·AccountLink·Me | ① **먼저 확인**: 카카오 id_token(account_email 포함)으로 로그인했을 때 GoTrue가 같은 인증된 이메일의 기존 계정(Google·이메일 OTP)에 자동 연결하는지 dev에서 실험하고 결과를 PR에 적기 ② kakao-oidc scope에 account_email 추가, exchange에서 email_verified 확인 ③ `account_status` RPC, `/account-link`, Edge `account-cleanup`(빈 계정만). `/verify-email`(인증번호)은 1차에서 빼고 내 정보에 '이메일 미확인' 표시만 ④ 내 정보 '로그인 방법'(연결하기·해제, 마지막 1개 해제 불가) ⑤ `EXPO_PUBLIC_AUTH_PROVIDERS`로 설정 안 된 수단 버튼 숨김(기본 kakao,email) ⑥ 개인정보처리방침 문구 ⑦ pgTAP·Deno·Jest·E2E(TC-AUTH-01~10). **⚠️ 사용자 작업**: 카카오 개인 개발자 비즈 앱 전환, 이메일 필수 동의 | T-010b, T-010c | P0 |
| T-007b | 클럽 탭·클럽 설정·새 클럽 시작 카드 목업대로 (2026-12-11 점검: 클럽 탭이 버튼 18개 나열, 클럽 설정에 헤더·뒤로가기 없이 ScrollView만 있어 화면 전체가 같이 스크롤되고 핸디캡·시상 바로가기가 비활성) | SCR-401·424·101a, 목업 ClubMenu·ClubSettings·HomeNewClub | ① 클럽 탭: 목업 순서·묶음, 운영 묶음은 운영진만, 가입 대기 수 배지 ② 클럽 설정: `View flex:1` + 고정 `ScreenHeader`(뒤로) + `ScrollView style flex:1`(내 정보와 같은 구조), 줄 목록으로 바꾸고 하위 화면 연결(이미 있는 handicap-policy·awards·places·series 연결, 없는 화면은 줄에 '준비 중'), 설정값을 줄 오른쪽에 요약 ③ 홈 시작 카드: 완료 판단은 서버 데이터(장소 1개 이상, 일정 1개 이상, 회원 2명 이상 또는 명부 1명 이상), [닫기]는 클럽·사용자별 저장 ④ 공통: 웹에서 헤더가 고정되고 본문만 스크롤되는지 E2E(스크롤 후 헤더 `toBeInViewport`) | T-007a | P0 |
| T-007c | 클럽 기본 정보 수정 (사용자 요구: 만들 때 정한 것은 설정에서 바꿀 수 있어야 함) | FR-A01, SCR-424·424a | `update_club` RPC(운영진, 새 마이그레이션): 이름(2~30자)·엠블럼(이미지 업로드는 T-060 전까지 글자 엠블럼과 색)·소개·지역(시군구). **종목은 경기 기록이 하나라도 있으면 바꿀 수 없음**(안내 문구). 바뀐 이름은 지난 기록·공유 카드에 영향 없음(클럽 id 기준). 감사 로그 남김. 클럽 설정 '이름·엠블럼·소개', '종목·지역' 줄의 '준비 중'을 연결. pgTAP(운영진만, 기록 있으면 종목 변경 거부)·E2E | T-007b | P0 |
| T-011 | 클럽 만들기 | FR-A01, E03, SCR-005·006 | RPC `create_club`(클럽+설정+기본 홈 레이아웃+storage_usage Free+Owner+기본 직책 3개+첫 임기), 템플릿 3종 선택 화면, 운영 설정 1장(운영 방식·첫 임기·직책, 건너뛰기 가능), 만든 뒤 클럽 홈 이동. club_titles·club_terms 테이블은 이 티켓에서 생성 | T-010 | P0 |
| T-012 | 초대 링크·카톡 공유 | FR-A02, A13, SCR-408·425 | RPC `create_invite`·`list_invites`·`revoke_invite`, 6자리 코드(혼동 문자 제외), 만료·사용 한도, 카카오 공유 카드(클럽명·엠블럼·회원 수), 링크 관리 화면. pgTAP: 초대 권한 정책 2종 | T-011 | P0 |
| T-013 | 초대 착지(웹앱) | FLOW-01, SCR-007·010·011, 03 §15.1 | `<도메인>/i/{code}` → [바로 시작] → `app.<도메인>/invite/{code}`, 로그인 후 초대 화면 복귀(리다이렉트 상태 보존), `preview_invite` 화면, 만료·차단 안내. 네이티브 지연 딥링크는 T-101 | T-012, T-081 | P0 |
| T-014 | 가입 처리 | FR-A02, A14, A15, F06 | RPC `accept_invite`(자동/승인, 실명 필수 시 표시 이름, 회칙 동의는 T-065에서 연결할 자리, 예전 회원 복원), 가입 대기 화면, 운영진 승인·거절(`approve_member`/`reject_member`) + 푸시 자리 | T-013 | P0 |
| T-014a | 운영진 가입 승인 화면 (감사 DoD·P0 목록) | FR-A02, SCR-407 | `list_pending_members` + 클럽 탭 [회원 관리 · 가입 승인] → 대기 카드에서 승인·거절. (문의·체험 탭·JoinInbox 전체는 T-144) | T-014, T-007b | P0 |
| T-015 | 클럽 전환·회원 목록 | FR-A03, SCR-406·407 | 상단 클럽 전환, 회원 목록(표시 이름·역할·레벨), 운영진 회원 관리(역할 변경은 Owner만) | T-014 | P0 |
| T-016 | 클럽 내 표시 이름 | FR-A14, SCR-426 | RPC `set_display_name`, 본인 수정·운영진 수정, 앱 전체에서 표시 이름 우선 사용 헬퍼 `useMemberName()` | T-015 | P0 |
| T-017 | 나가기·강퇴·재가입·Owner 넘기기 | FR-A15, FLOW-14, SCR-426~429 | RPC `leave_club`·`remove_member`·`unblock_member`·`transfer_ownership`, 감사 로그, 중립 알림 문구, 랭킹에서 숨김. pgTAP: Owner 나가기 거부, Owner 강퇴 거부, 차단 회원 재가입 거부, 복원 시 xp 유지 | T-015 | P0 |
| T-017a | 운영진 회원 상세·강퇴·표시 이름 (감사 DoD·P0 목록) | FR-A03, A14, A15, SCR-427 | 회원 관리에서 회원 상세 → 표시 이름 수정·역할(Owner)·강퇴(사유·재가입 차단). 차단 해제는 기존 `/club/membership` | T-017, T-014a | P0 |
| T-018 | 클럽 설정 화면 | SCR-424 | 가입 방식, 초대 권한, 실명 필수, 공개 범위(P2라 비활성 표시), **운영 방식(초대 가입/명부 운영)·회원 공개 범위**, 자동 확정 시간, 족구 세트 규칙, 편짜기 권한·상시 진행자 | T-015 | P0 |
| T-019 | 명부 회원·폐쇄 운영 | FR-A21, A22, FLOW-18, SCR-431·432, 04 §6-2 | profiles 자리 계정 열, roster_links, member_private(RLS P11), Edge `roster-add`(한 명·붙여넣기·엑셀), 명부 운영 시 초대·가입 차단, 명부 표시 배지, 계정 연결 링크와 `claim_roster_member`(모든 user_id 참조 병합 함수 `merge_member_references()` + "user_id 열을 가진 모든 테이블이 병합 목록에 있는지" pgTAP), 명부 회원이 낀 경기는 운영진 확인으로 확정. 테스트: 병합 후 출석·경기·레이팅·시상·찬조가 실제 계정으로 이어짐 | T-015, T-018 | P0 |
| T-019a | 명부 계정 연결 링크 발급·공유 (감사 DoD·P0 목록) | FR-A22, SCR-431·432, FLOW-18 | `list_roster_members`·`preview_roster_claim`, 명부 화면 행마다 [계정 연결 링크 보내기](공유/복사), SCR-432 "이 기록이 내 것이 맞나요?" 미리보기·로그인 복귀. pgTAP·Jest·E2E·compare 캡처 | T-019 | P0 |

## M2. 일정·소통

| ID | 제목 | 근거 | 완료 조건 | 선행 | P |
|---|---|---|---|---|---|
| T-020 | 일정 스키마·생성 | FR-A04, 04 §3 | 마이그레이션 `0002_events.sql`(events, event_facilitators, event_rsvps, event_guest_rsvps, attendance, no_shows, notices, notice_reads), RPC `upsert_event`(RRULE → 12주 인스턴스), 일정 생성·수정 화면 SCR-403 | T-004 | P0 |
| T-020a | 일정 편집 보강 (감사 2026-12-10 §2.2·3.3-1) | FR-A04, B27, SCR-403 | 유형(정기/월례회/친목), 종료 시각, 응답 마감, 지도 링크, 진행자, 골프 라운드 정보(스크린/필드·코스·첫 티타임, `0054_event_editor.sql`), 수정 화면 `/event/[id]/edit`, 저장 후 다음 행동 안내. E2E: 화면에서 월례회 생성 → 일정 상세에 핸디·일괄 입력·순위·시상 진입 | T-020 | P0 |
| T-020b | 장소 관리·기본 장소 | FR-A30, SCR-438·403, 목업 Places·EventRepeat | 새 마이그레이션 club_places(+RLS: 회원 읽기, 운영진 쓰기 RPC 전용)·events.place_id·clubs.home_place_id, `upsert_place`·`archive_place`·`set_default_place`(미래 일정 적용 옵션), 일정 만들기 장소 칩(기본 미리 선택·직접 입력), 설정 > 장소 관리. pgTAP·Jest·E2E(기본 장소로 일정 만들기 → 이 일정만 다른 장소) | T-020a | P0 |
| T-020c | 반복 일정 규칙·시리즈 | FR-A31, SCR-403·439, 목업 EventRepeat | core `events/recurrence.ts`(지원 RRULE 파싱·전개·미리보기, 테스트 벡터 파일을 pgTAP와 공유), 새 마이그레이션 event_series·events 열 추가·기존 series 이어 붙이기, `create_series`·`preview_series`, pg_cron `extend_series`, 반복 UI(매주 요일 여러 개·격주·매월 N번째/마지막 요일·N일·말일, 끝 3종, 미리보기), 반복 일정 목록 | T-020b | P0 |
| T-020d | 반복 일정 수정·취소 범위 | FR-A32, SCR-403a·439, 목업 EventScope | `update_series`(this/following/all, 덮어쓰기 옵션, 규칙 변경 시 분할), `cancel_event`(this/following), 취소 표시(목록·상세·캘린더·홈 카드), rsvp 거부, 기록 있는 일정 보호, 알림 묶음 1번. pgTAP(TC-DB-SER)·E2E(굿샷 월례회: 매월 셋째 일요일 만들기 → 2월만 장소 변경 → 이후 시간 변경 시 2월 유지 → 8월 취소) | T-020c | P0 |
| T-020e | 연간 일정표 | FR-A33, SCR-439a, 목업 YearPlan | `get_series_plan`·`update_series_plan`(한 트랜잭션, 기록 보호, 알림 1번)·`copy_series_next_year`, 표 편집 UI(날짜·장소·시각·쉬는 달), 공유 글·이미지 카드, 일정 탭 진입. pgTAP·E2E(굿샷: 1년 일정 만들기 → 2월 장소·7·8월 쉬는 달 한 번에 저장 → 공유 카드 → 2028 이어 만들기) | T-020d | P0 |
| T-021 | 일정 목록·상세·참석 응답 | FR-A05, FLOW-02, SCR-102·402 | RPC `rsvp`(정원·대기·자동 승격), 하단 고정 응답 버튼, 참석 인원 Realtime, 아웃박스 경유, 클럽 홈 `next_event` 블록 | T-020, T-009 | P0 |
| T-021a | 일정 상세 목업대로 (감사 2026-12-10 §2.1·3.3-4) | FR-A05, FLOW-02, SCR-102 | 목업 EventDetail 순서: 상단 바(뒤로·카톡 공유), 유형 칩·제목, 정보 카드 4행(일시 / 장소+지도 / 응답 마감(warning) / 진행자+편짜기·조편성 진입), 참석 현황(참석/정원, 미정·불참, 진행 막대, 아바타 6열·12명 넘으면 더 보기), 하단 고정 응답(결과 문장 + 3버튼 고른 상태). 목업에 없는 상태: 대기 순번, 마감 후 비활성, 정원 없음, 진행자 미지정(운영진 [진행자 지정]), 편성 전이면 회원에게 '보기' 숨김. 월례회 버튼 묶음 카드. `0057_event_detail.sql`(get_event_detail에 진행자·미정/불참 수·편성 상태). E2E: 족구 데모로 영역 순서·응답·공유, 회원 편짜기 보기, 월례회 카드 | T-021, T-020a | P0 |
| T-021b | 클럽 홈 다음 일정 카드 (감사 2026-12-10 §2.9·3.3-5) | FR-A05, FLOW-02, SCR-101 | 목업 Main 상단 카드: "다음 일정 · 마감까지 n일/n시간", 제목(누르면 일정 상세), 일시·장소, 참석 n명 · 정원 m명, [참석][불참][미정] 홈에서 바로 응답(고른 상태·응답 결과 문장). 목업에 없는 상태: 일정 없음(운영진 [일정 만들기] / 회원 문장), 대기 순번, 마감 후 비활성, 응답 실패, 로딩 스켈레톤. 공용 상단 바 뒤로 버튼을 선 아이콘으로. E2E: 골프 데모로 홈에서 참석 → 일정 상세에 반영 | T-021a | P0 |
| T-021c | 참석 응답 아웃박스 (감사 DoD·#98 P0 목록) | FR-A05, NFR-06, SCR-102·101, 05_API §3 | RSVP를 `src/lib/outbox` 경유(`OUTBOX_RSVP`). 일정 상세·홈 다음 일정 카드 모두. 오프라인·일시 실패는 큐에 남기고 "연결되면 응답을 보낼게요", 연결되면 flush·재시도. 서버 거절(`RSVP_CLOSED` 등)은 큐에서 제거하고 오류. 멱등키 uuid. Jest(전송·오프라인 큐·거절)·E2E(오프라인 응답 → 온라인 반영) | T-021b, T-009 | P0 |
| T-022 | 출석 | FR-A09, A11, FLOW-03, SCR-404·405 | 운영진 명단 체크(응답자 기본 체크), QR(30초 갱신 서명 토큰) 표시·스캔, `confirm_attendance`(노쇼 기록) | T-021 | P0 |
| T-022a | QR 출석 보강 (감사 2026-12-10 §2-9) | FR-A09, FLOW-03, SCR-404·405 | 운영진 QR **이미지** 표시(`react-native-qrcode-svg`), 회원 홈·일정 상세 [QR로 출석] → `/scan`(SCR-405), 웹 `QrScanner`(BarcodeDetector·사진) + 붙여넣기 폴백. E2E: 홈/상세 → 스캔 화면, 출석 QR 세그먼트 캡처 | T-022 | P0 |
| T-023 | 공지 | FR-A07, SCR-103·410 | 작성·고정·읽음 수, 홈 `pinned_notice` 블록 | T-020 | P0 |
| T-024 | 알림 파이프라인 (웹 푸시) | FR-A08, A18, 02 §6, 03 §8·§15.3 | push_tokens(web 구독)·notification_prefs·notifications, 서비스 워커 푸시 수신·알림 탭 시 해당 화면 열기, `PushRegistrar` 웹 구현, Edge `push-dispatch`(Web Push VAPID 제공자, 방해금지 이연, 묶음, 410 구독 삭제), pg_cron 1분, 앱 안 알림함 SCR-501(항상 동작), 설정 SCR-505, 운영진용 '알림 받는 회원 수'. 02 §6의 키 전부 연결 | T-020 | P0 |
| T-025 | 회비 장부 | FR-A10, SCR-409 | dues_items·dues_payments, 납부 체크, 미납 리마인드 푸시, 회원은 본인 현황만 | T-024 | P1 |
| T-028 | 찬조 내역 | FR-H05, SCR-409a | sponsorships(RLS P13), 등록·수정·삭제, 회원별·연도별 합계, 공개 범위, 회비와 함께 재정 요약, 엑셀 내보내기, 시상 상품 연결(T-047 이후 활성) | T-025 | P1 |
| T-026 | 카톡 공유 카드(일정) | FR-A12 | 일정 공유 → 카카오 공유(웹 OG 이미지 사용) | T-081 | P0 |

## M3. 족구

| ID | 제목 | 근거 | 완료 조건 | 선행 | P |
|---|---|---|---|---|---|
| T-030 | core: 족구 Elo | 04 §5.2 | `rating/elo.ts`(팀 평균, K 40/24, 세트 가중 옵션), 문서 테스트 벡터 4개 + 경계값 테스트 | T-003 | P0 |
| T-031 | core: 자동 편짜기 | FR-B22, B26, 03 §6.1 | `teams/balance.ts`(스네이크 → 1:1 교환 탐색, 최근 같은 팀 패널티, 같은/다른 팀 고정 조건, 시드 재현성, 배치 중=클럽 평균). 테스트: 시드 고정 결과, 고정 조건 위반 0, 팀 수 2~4 | T-003 | P0 |
| T-032 | 경기·레이팅 스키마 | 04 §4·5 | `0003_matches.sql`: team_sheets·team_slots·`can_make_teams`, matches·participants·jokgu_sets·confirmations·disputes·seasons·player_ratings·rating_events, 함수 `apply_match_rating`·`rebuild_ratings`, 확정 트리거. pgTAP: 편짜기 정책 3×3 매트릭스, 서버 전용 쓰기 거부, 재계산 결과 일치 | T-020, T-030 | P0 |
| T-033 | 편짜기 화면 | FR-B22, B25~27, FLOW-04, SCR-205 | 자동/수동/드래프트 세그먼트, 드래그 + 탭 배정, 팀 평균·차이(50점 이상 경고), Edge `teams-balance`, `save_team_sheet` 낙관적 잠금(충돌 안내), Presence 표시, 확정 → 카톡 공유 | T-031, T-032, T-022 | P0 |
| T-033a | 편짜기 보강 (감사 2026-12-10 §2.4·3.3-6) | FR-B22, B25, FLOW-04, SCR-205 | 목업 Teams대로: 상단 바(제목·일정·출석, 함께 편집 중인 운영진 "○○ 보는 중" — 05_API §4 `event:{id}:teams` Presence, 저장하면 broadcast로 다른 편집자 화면 다시 불러오기), 안내 "n인제 · n팀", 팀 카드(● ▲ 기호·평균 천 단위·2열 회원 칸·손잡이), 실제 실력 점수(배치 중·기록 없음은 참가자 평균, core `resolveTeamRatings` — Edge `teams-balance`와 같은 규칙), 손잡이 끌어 놓기 배정 + 탭 배정(접근성), "아직 안 정한 회원 n명" 점선 상자, 남은 회원이 있으면 확정 불가, 확정 뒤 팀별 명단 공유 글·이미지 카드 PNG(공유 또는 저장), 회원은 확정된 편성만 보기. E2E: 족구 데모로 마우스 끌어 놓기 → 두 운영진 보는 중·저장 알림 → 확정 → 공유 글·카드 캡처 | T-033 | P0 |
| T-034 | 족구 경기 입력 | FR-B20, B03, SCR-202 | 편성 불러오기, 세트 스테퍼, 클럽 세트 규칙·듀스 상한 검증(core `sports/jokgu`), `submit_jokgu_match`(운영진 즉시 확정), 오프라인 저장 | T-033 | P0 |
| T-034a | 족구 입력 보강 (감사 2026-12-10 §3.3-2) | FR-B20, SCR-202, FLOW-04 | ① 팀 선택(오늘·일정 편성 불러오기 또는 회원 목록에서 1팀/2팀 배정) ② 세트 점수(클럽 `club_settings` 세트 규칙으로 검증, 팀 카드 평균 실력 점수) ③ 저장(결과 요약 버튼, 확인 요청 대상·운영진 바로 확정 안내, 아웃박스 경유 오프라인 저장). E2E: 기록 탭에서 바로 경기 1건 저장, 클럽 규칙 바꾸면 검증 바뀜 | T-034 | P0 |
| T-035 | 확인·이의제기·자동 확정 | FR-B02, B21, SCR-201·204·209 | 기록 탭 확인 요청함, `confirm_match`·`dispute_match`·`resolve_dispute`, pg_cron `auto_confirm_matches`, 확인 요청 푸시, 확정 시 실력 점수 반영 | T-034, T-024 | P0 |
| T-035a | 기록 탭 목업대로 (감사 2026-12-10 §2.8·3.3-8) | FR-B02, B03, B21, SCR-201, 목업 Record | 목업 Record 순서: 제목, "확인 요청 n건" 카드(족구: 종목·때·입력자, ● 1팀 세트 승수 ▲ 2팀 (나), 세트 점수 / 골프: 스크린·필드·코스·홀·파, 타수 순 점수), [결과 맞아요](2) · [이의제기](1, 테두리·위험 색 글자 → 경기 상세), "최근 경기" 목록 카드(승·패 세트 · 팀, 대기=warning 시계 "상대 확인을 기다리는 중 · n시간 남음" / 확정=success 체크 "확정 · 실력 점수 −n.n"), 탭 바 위 떠 있는 [+ 경기 기록하기](종목별 입력으로). 목업에 없는 상태: 확인할 경기 없으면 영역 숨김, 경기 없으면 빈 상태 + [첫 경기 기록하기], 진 경기는 빨강 없이, 불러오기·확정 실패 안내. 경기·참가자·세트·골프 점수를 한 번에 조회(`features/record/api.ts`, zod). E2E: 족구 데모로 확인 카드·최근 경기 → 확인하면 카드·배지 사라짐 | T-035, T-007a | P0 |
| T-036 | 랭킹·개인 기록 | FR-B04, B05, B24, SCR-301~303 | `get_leaderboard`(배치 중 표시), 내 순위 카드, `get_member_stats`(추이 그래프, 승률, 베스트 파트너), 계산 방식 설명 화면, 홈 Top3 블록 | T-035 | P0 |
| T-037 | 시즌 | FR-B06, SCR-304 | 시즌 생성(기본 6개월), 종료 시 순위 박제·시즌 배지, 시즌 필터 | T-036 | P1 |
| T-038 | 확정 경기 수정 | NFR-08 | `edit_confirmed_match`·`void_match`(운영진, 감사 로그, `rebuild_ratings`) | T-035 | P1 |

## M4. 골프

| ID | 제목 | 근거 | 완료 조건 | 선행 | P |
|---|---|---|---|---|---|
| T-040 | core: 클럽 핸디캡 | 04 §5.2 | `rating/handicap.ts`(차이값, 9홀 합산, WHS 소수 라운드 표, 스크린·필드 분리, 로컬룰 라운드 제외 옵션). 표의 모든 구간 테스트 | T-003 | P0 |
| T-041 | 골프 스키마·함수 | 04 §5 | `0004_golf.sql`: golf_rounds·golf_scores, `recompute_handicap`, `submit_golf_round`. pgTAP | T-032, T-040 | P0 |
| T-042 | 골프 라운드 입력 | FR-B10, B11, FLOW-05, SCR-203 | 스크린/필드, 최근 코스 칩, 18/9홀·파, 동반자(최근 순), 숫자 패드, 홀별 입력 펼침, 로컬룰 체크(멀리건), 동반자 확인 | T-041, T-035 | P0 |
| T-043 | 골프 조편성 | FR-B15, B13, **B17**, SCR-206 | 자동(조별 평균 핸디 균형, core balance 재사용) + **고정 조건 4종(함께 묶기·반드시 분리·특정 조 고정·조장 지정)**, 모순 조건 안내(`CONSTRAINT_CONFLICT`), 저장된 조건 불러오기(saved_group_constraints), 조 인원 2~4명·조 수 지정, Edge `groups-balance`, 수동 조정, 카톡 공유. core 테스트: 조건 위반 0, 조별 평균 핸디 차이 최소 | T-033, T-041 | P0 |
| T-043a | 골프 조편성 보강 (감사 2026-12-10 §2.5·3.3-3) | FR-B13, B15, B17, B18, SCR-206, SCR-102, SCR-424 | 일정 상세 종목별 주요 버튼(골프=조편성 하기/내 조 보기), 실제 핸디(대회 고정 핸디 → 일정의 스크린/필드 클럽 핸디캡, `0055_golf_groups.sql` `list_group_handicaps`, 기록 없으면 클럽 평균), 조 인원 2~4명·조 수(최대 12조), 조별 티타임·시작 코스(`team_sheet_groups`), 클럽 골프 출발 기본값(FR-B18 `0056_golf_tee_defaults.sql`: 티 간격·두 코스 출발 기준 조 수·코스 이름, 클럽 설정에서 수정, 조편성에서 일정별로 한/두 코스 변경), 조별 명단·조장·티타임 공유 글(공유 시트 없으면 복사), 이미지 카드 PNG(40명 한 장, 공유 또는 저장), 회원용 "내 조" 보기. E2E: 굿샷 데모로 조편성 → 공유 글·이미지 카드 캡처, 회원이 내 조 확인 | T-043 | P0 |
| T-044 | 월례회 | FR-B13, FLOW-06, SCR-207·208 | 일정 유형 월례회, 운영진 일괄 입력(표 형태), 그로스/네트 순위(T-046 이후 핸디 스냅샷 기준), 결과 공유 카드, 명예의 전당 반영 | T-043 | P1 |
| T-044a | 월례회 결과·시상 이미지 카드 (감사 2026-12-10 §3.3-7) | FR-A12, B13, B16, H02, FLOW-06, SCR-208, SCR-211 | 순위표(SCR-208)를 목업 Ranking 순위 목록 모양으로(1위만 강조색·이름 첫 글자·보조 줄·점수), 그로스/네트 전환, 네트는 그로스·적용 핸디·근거(대회/스크린/필드 핸디), 확정된 시상 목록, 결과 공유 글·이미지 카드 PNG(공용 `share/listCard`, 공유 또는 저장). 시상 화면(SCR-211): 확정되면 시상 카드 공유, 확정 전에는 운영진만 미리보기·확정, 회원은 일정 상세 "시상 결과"로 들어가 확정 결과만. 화면 코드 숫자 `fontSize` 제거. E2E: 굿샷 11월 월례회로 순위·네트 근거 → 결과 글·카드 → 시상 카드 → 회원 시상 결과 캡처 | T-044, T-047 | P0 |
| T-045 | 골프 통계·랭킹 | FR-B04, B14 | 랭킹 스크린/필드 토글, 평균 타수·베스트·최근 5라운드 | T-042 | P0 |
| T-046 | 조건별 핸디 정책 | FR-B16, SCR-210·435, 04 §6-2 | handicap_policies·member_fixed_handicaps·handicap_snapshots, core `handicap/policy.ts`(기준값·가산/고정 규칙·합산 방식·상하한·반올림·나이 기준) + 테스트 벡터, 정책 편집 화면, 대회 핸디 미리보기·수동 조정(사유)·고정, 순위표에 적용 근거 표시. 월례회 네트 계산은 스냅샷 기준 | T-041, T-019 | P1 |
| T-047 | 시상·중복 수상 방지 | FR-H01~H04, FLOW-20, SCR-211·436·437 | award_types·award_grants, core `awards/assign.ts`(우선순위 배정, 대회 내 개수 제한·기간 재수상 금지·묶음 중복 금지·연간 횟수, 다음 순위 승계, 건너뛴 사유) + 테스트, 시상 항목 관리, 시상 미리보기·확정(수동 변경 사유 필수), 수상 이력·다음 수상 가능일, 명예의 전당·피드 연동 | T-044, T-046 | P1 |
| T-048 | 시상 취소(revoke_award) | FR-H03, 05_API §2.9 | RPC `revoke_award`(grant_id, reason): 운영진만, status=revoked + 감사 로그, 멱등. 앱 수상 이력에서 취소 UI. pgTAP: 비운영진 거부·사유 필수·감사 로그 | T-047 | P1 |
| T-048a | 골프 스코어카드 (홀별 입력 확장) | FR-B10·B14(P1 일부), SCR-203·204·438b, FLOW-05, 04 §5·§6-2a | ① `golf_venue_courses.hole_pars int[]` 선택 열(길이=holes, 합계=par, 원소 3\|4\|5). 없으면 파 미상. SCR-438b 등록·수정 제안에 "홀별 파 입력" 펼침(기본 4, 3·4·5 칩). ② SCR-203 [홀별]: 스코어카드 그리드(1~9 OUT / 10~18 IN, 행=나·동반자, 홀마다 −/+ 스테퍼, 기본값=그 홀 파 또는 4). 합계→위 큰 숫자. 동반자 행은 [동반자 타수도 입력] ON일 때만. ③ SCR-204: `hole_scores` 있으면 표(홀·파·선수 타수, OUT/IN/TOT, 파 대비 +/−). 버디↓ ○(이글 ◎)·보기 □·더블↑ ■(색+모양). 가로 스크롤 없이 OUT·IN 세로(390). 없으면 총타수만. ④ [스코어카드 수정]: 확정 전 입력자·동반자, 확정 후 `edit_confirmed_match` 권한(운영진·사유). 감사 로그. 기존 RPC 확장(길이=홀 수, 각 1~15, 합계=gross). ⑤ 통계: 홀별 있으면 버디·파·보기 수 한 줄(FR-B14). ⑥ core 스코어카드 계산+Vitest, pgTAP(검증·권한), E2E(입력→상세→수정), 캡처(라이트·목업 나란히 `artifacts/screens/compare`). **마이그레이션 PR은 슬롯 1개 규칙**: T-137(0085대) 머지 후 main 마지막+1 | T-042, T-049a | P0 |
| T-049 | 골프장 기초데이터·검색 | FR-B28, 04 §6-2a, SCR-438a, 목업 CourseSearch | 새 마이그레이션(번호는 PR 시점 main + 1): golf_venues·golf_venue_courses·golf_course_suggestions, RLS·grant, 연결 열. `search_golf_venues`. 문체부 CSV 가져오기 스크립트(멱등) + dev에 실행. 골프장 고르기 시트를 장소 관리(골프 클럽)·일정 만들기·라운드 입력(SCR-203)에 연결, 전반/후반 칩 → course_name·holes·par 자동, 조편성 코스 이름 연동(FR-B18). pgTAP·Jest·E2E | T-020b, T-042 | P0 |
| T-049a | 코스 등록·수정 제안 | FR-B29, SCR-438b, 목업 CourseEdit | `add_golf_courses`(코스 없을 때만)·`add_golf_venue`·`suggest_golf_course_change`·`review_golf_suggestion`(service role), 하루 10건 제한, 홀 합계 경고. 운영팀 승인은 1차에서 SQL/스크립트(관리 화면은 P1). **⚠️ 운영팀 작업**: 굿샷 자주 가는 골프장 코스 미리 입력 | T-049 | P0 |

## M5. 성장

| ID | 제목 | 근거 | 완료 조건 | 선행 | P |
|---|---|---|---|---|---|
| T-050 | XP·레벨 | FR-C01, 04 §6 | xp_rules·xp_events·level_thresholds 시드, `award_xp`(일일 한도, 중복 방지), 참석 응답·출석·경기 확정·확인해주기·승리·베스트 트리거, core `gamification/xp.ts` | T-035, T-042 | P0 |
| T-051 | 배지·칭호 | FR-C02, C03, SCR-502·503 | badges·user_badges·titles 시드, 판정 로직(core), 대표 배지 3개, 칭호 장착 | T-050 | P0 (칭호 P1) |
| T-052 | 활동 피드 | FR-C05 | feed_items 자동 생성(레벨업·배지·라이프 베스트·연승), 리액션, 홈 `activity_feed` 블록 | T-050 | P1 |
| T-053 | 레벨업 축하·프로필 | FR-C01, SCR-502·504 | 축하 모달 1회, 내 프로필(레벨 링·XP·배지·클럽별 기록) | T-051 | P0 |
| T-054 | 클럽 레벨 | FR-C04, E06 | club_xp 집계, 엠블럼 프레임 진화 | T-050 | P1 |
| T-055 | 댓글 (일정·경기·피드) | FR-A19, FLOW-17, 04 §6-1, 05 §2.8 | 마이그레이션(comments, comment_reports, RLS P10, `comments_public` 뷰) + RPC 6종, `CommentThread` 컴포넌트(최근 2개 + 모두 보기 + 입력창), SCR-105a, @언급 자동완성, 알림 키 3종(묶음 10분), 수정·삭제·숨김·신고, 1분 5개 제한, 카톡 공유 카드에 댓글 수. core `comments/mentions.ts`(본문에서 언급 추출·검증) + 테스트. pgTAP: 다른 클럽 차단, 운영진 전용 앨범 사진에 회원 댓글 거부, 숨김 원문 비노출, 도배 제한 | T-021, T-035, T-052, T-024 | P1 |

## M6. 규칙·회칙·클럽 홈

| ID | 제목 | 근거 | 완료 조건 | 선행 | P |
|---|---|---|---|---|---|
| T-060 | 규칙 스키마·검색 | FR-D01, D02, 04 §7 | `0006_rules.sql`, 시드(골프 R&A·USGA 2023 요약, 족구 협회 규칙 요약 — 직접 작성, 원문 금지), 동의어 시드, core `rules/search.ts`(초성·동의어), RPC `search_rules` | T-004, T-003 | P0 |
| T-061 | 규칙 화면 | FLOW-07, SCR-411·412 | 검색(동의어 안내), [우리 클럽]/[공식] 필터, "다르게 적용" 배지, 상세(요약·조항·버전·원문 링크), 진입점 3곳 | T-060 | P0 |
| T-062 | 로컬 규칙 편집 | FR-D03~D05, FLOW-08, SCR-413·414 | 템플릿 추가, 적용 범위, 이력, 변경 푸시·비교, 확인률 | T-061, T-024 | P0 (이력·확인률 P1) |
| T-063 | 로컬 규칙 ↔ 경기 연동 | FR-D06 | 점수 영향 규칙을 club_settings·경기 입력에 반영(듀스 상한, 멀리건 표시, 핸디캡 제외 옵션) | T-062, T-034, T-042 | P1 |
| T-064 | 회칙 작성·이력 | FR-F01~F03, F07, SCR-415~417 | `0007_bylaws.sql`, 표준 템플릿, 붙여넣기 자동 분리(core `bylaws/parse.ts` + 테스트), 버전·조 단위 비교, 검색·조항 공유·PDF 내보내기(P1) | T-004 | P0 |
| T-065 | 회칙 개정 투표·동의 | FR-F04~F06, FLOW-09, SCR-418, SCR-008 | 투표(마감·의결 기준·정족수), 가결 시 자동 시행, 개정 동의, **가입 시 회칙 동의를 T-014에 연결** | T-064, T-014 | P0 (투표 P1) |
| T-066 | 클럽 홈 블록·편집 | FR-E01~E04, FLOW-12, SCR-101·106 | home_layouts, 블록 9종 렌더(02 §5 빈 상태 포함), 편집(색·커버·엠블럼, 켜기/끄기, 드래그+탭 이동), 미리보기·게시·되돌리기 | T-021, T-023, T-036 | P0 |

## M7. 미디어·용량

| ID | 제목 | 근거 | 완료 조건 | 선행 | P |
|---|---|---|---|---|---|
| T-070 | 스토리지 기반 | 03 §4, 04 §10 | `0008_media.sql`(albums, media, storage_usage, upload_reservations, user_upload_daily, plans 시드, media_reports), `StorageProvider`(R2·로컬 MinIO), core `media/quota.ts` + 테스트 | T-004 | P0 |
| T-071 | 업로드·읽기 함수 | FR-G03, G10, G11, G17, 05 §3.1~3.4 | Edge `media-upload-init`(용량 예약·한도·중복 해시)·`complete`(HEAD·매직 바이트)·`read-urls`·`delete`, 예약 만료 정리 cron. 오류 코드별 Deno 테스트 | T-070 | P0 |
| T-072 | 앨범·업로드 화면 | FR-G01~G08, FLOW-10, SCR-419~421 | 앨범 목록·상세, 30장 선택, 기기 압축·썸네일, 병렬 3개, 진행률·실패 재시도·백그라운드, 뷰어·저장·신고, 홈 갤러리 블록 | T-071 | P0 (영상 P1) |
| T-073 | 용량 알림·관리 | FR-G12, G13, FLOW-11, SCR-422 | 80·95·100% 알림(중복 방지), 사용량 게이지·큰 파일 정리, 매일 대사 cron, 원가 집계 | T-071, T-024 | P0 |
| T-074 | 플랜·결제 | FR-G14~G16, SCR-423 | `billing-status`, RevenueCat 구매 흐름, `billing-webhook`(서명·멱등·유예), 기능 플래그 `billing_enabled=false`(파일럿) | T-073 | P1 |
| T-075 | 신고·숨김 | FR-G07 | 신고 접수, 운영진 숨김, 관리자 삭제 | T-072 | P0 |
| T-076 | 사진 댓글 | FR-A19 | 사진 뷰어(SCR-421) 아래 댓글 시트, T-055의 `CommentThread` 재사용, 운영진 전용 앨범 권한 반영 | T-055, T-072 | P1 |

## M8. 웹사이트

| ID | 제목 | 근거 | 완료 조건 | 선행 | P |
|---|---|---|---|---|---|
| T-080 | 웹 뼈대·랜딩·정책 | FR-W01, W07, W09 | `apps/web` Next.js, ko/en, 토큰 CSS, 랜딩·약관·개인정보처리방침·지원 페이지 | T-001 | P0 |
| T-081 | 초대·공유 착지 + OG 이미지 | FR-W02, W03, W05 | `/i/[code]`(preview_invite), `/e`·`/m`·`/b` 착지, 비회원 최소 정보, OG 이미지 생성 | T-080, T-012 | P0 |
| T-082 | 앱 링크 검증 파일 | FR-W06 | AASA·assetlinks.json, HTTPS·리다이렉트 없음 확인 스크립트 (2차 네이티브 출시 전에만 필요) | T-080 | P2 |
| T-083 | 웹 계정 삭제 요청 | FR-W08, NFR-04 | 로그인 후 삭제 요청 → Edge Function(익명화·삭제 작업 등록), 완료 메일/안내 | T-080, T-090 | P0 |
| T-084 | 게스트 참석 응답 | FR-A06, W04 | `/g/[token]`, Edge `guest-rsvp`, IP 제한 | T-080, T-021 | P1 |

## M9. 출시 준비·파일럿

| ID | 제목 | 근거 | 완료 조건 | 선행 | P |
|---|---|---|---|---|---|
| T-090 | 앱 내 계정 삭제 | NFR-04, SCR-506 | 계정 삭제(프로필·토큰·알림 삭제, 경기 기록 "탈퇴한 회원" 익명화, 업로드 미디어 처리), 데이터 내보내기 | T-017 | P0 |
| T-091 | 분석 이벤트 | PRD §9 | analytics_events, KPI 6개 주간 집계 쿼리 | T-021, T-035 | P0 |
| T-092 | 접근성·다크·큰 글자 점검 | UX-05, UX-09 | 핵심 10화면 스크린리더 라벨, 글자 1.3배 레이아웃, 다크 테마 확인 결과를 PR에 첨부 | M1~M7 | P0 |
| T-093 | 웹앱 배포 | 03 §10·§15 | `app.<도메인>`(production)·PR별 미리보기 주소(staging) 자동 배포, SPA 라우팅·캐시 헤더(서비스 워커 파일은 no-cache), 새 버전 안내 동작 확인 | T-092 | P0 |
| T-097 | 홈 화면 추가·알림 켜기 안내 | FR-A17, FLOW-16, SCR-508·509 | `InstallPrompt` 어댑터: 카톡 인앱 브라우저 감지 → 외부 브라우저 안내, Android 설치 버튼, iPhone 그림 안내, 노출 빈도 규칙, 서비스 워커 캐시·업데이트(03 §15.4) | T-024, T-093 | P0 |
| T-094 | 파일럿 시드·스테이징 | 04 §13 | 두 동호회 클럽·로컬 규칙·회칙 초안을 staging에 등록, 운영진 계정 Owner 지정 | T-093 | P0 |
| T-095 | E2E 핵심 흐름 | 08_TEST_PLAN | Playwright(모바일 기기 에뮬레이션, staging 웹앱): FLOW-01(가입), 02(참석), 04(편짜기→경기→확정), 05(골프), 10(업로드), 16(홈 화면 안내) | T-093 | P0 |
| T-096 | 스토어 등록 자료 | 스토어 정책 | 개인정보 라벨·데이터 안전 섹션, 스크린샷, 지원·개인정보 URL, 계정 삭제 웹 링크 (M10으로 이동) | T-083, T-100 | P2 |

## M10. 2차 네이티브 출시 (PRD 4.3 전환 조건 충족 시)

| ID | 제목 | 근거 | 완료 조건 | 선행 | P |
|---|---|---|---|---|---|
| T-100 | 네이티브 빌드 | 03 §15.5 | EAS development/preview/production 프로필, 번들 ID, 아이콘·스플래시, TestFlight·Play 내부 테스트 배포 | 파일럿 결정 | P2 |
| T-101 | 네이티브 어댑터 | 03 §15.2 | MMKV 저장소, 카카오·Apple 네이티브 로그인(`signInWithIdToken`), expo-image-manipulator, expo-camera QR, 카카오 네이티브 공유, 지연 딥링크 | T-100 | P2 |
| T-102 | 네이티브 푸시 | 03 §15.3 | expo-notifications 등록, `PushProvider` Expo 구현, 웹·네이티브 동시 구독 사용자 중복 발송 방지 | T-100 | P2 |
| T-103 | 앱 링크 연결 | FR-W06 | T-082 검증 파일 활성화, `/i/{code}` 등 링크가 설치 기기에서 앱으로 열림 | T-082, T-101 | P2 |
| T-104 | 스토어 결제 | FR-G15, 03 §9 | RevenueCat(T-074) 앱 내 구독, 웹앱은 웹 결제 유지 | T-074, T-100 | P2 |
| T-105 | 네이티브 E2E | 08 §7 | Maestro로 TC-E2E-01~08 재실행 | T-101, T-102 | P2 |

## M11. 운영 연속성 (연말 인수인계 전 완료)

| ID | 제목 | 근거 | 완료 조건 | 선행 | P |
|---|---|---|---|---|---|
| T-120 | 운영진 임기·직책 | FR-A23, A25, SCR-433·433a | term_officers(RLS P12), 직책 관리(추가·이름 변경·순서·권한·보관, 회장 고정), 임기 생성·직책 지정(이름 스냅샷), 역대 운영진, 임기 요약 `get_term_summary`. pgTAP: 직책 보관·이름 변경 후 지난 임기 표시 불변, 회장 직책 보관 거부 | T-017, T-011 | P1 |
| T-121 | 기록 내보내기 | FR-A24 | Edge `club-export`: 회원·출석·경기·핸디·시상·찬조·회비 시트별 xlsx + 사진 목록 CSV, 서명 URL 24시간 | T-028, T-047 | P1 |
| T-123 | 기록 보존·역대 조회 점검 | FR-A25 | 권한별 조회 표(FR-A25 ①~④)를 RLS 테스트로 고정: 인수 전후 이전 운영진/새 운영진/회원 각각 회비 장부·인계 메모·감사 로그·찬조·핸디 스냅샷 조회 결과 검사, 모든 목록 화면에 임기 필터 | T-122 | P1 |
| T-122 | 인수인계 | FR-A24, FLOW-19, SCR-434 | handovers, 점검표 서버 계산, 인계 메모, 요청·취소·수락·되돌리기 RPC(권한 이관 트랜잭션), 결제자 이관 안내, 피드·푸시, 감사 로그. pgTAP: 수락 전 권한 불변, 수락 후 새 Owner 1명, 이전 운영진 member, 진행 중 인수인계 중복 거부, 7일 후 되돌리기 거부 | T-120, T-121 | P1 |

## M14. 화면 리프레시 (2026-12-13 채택)

| ID | 제목 | 근거 | 완료 조건 | 선행 | P |
|---|---|---|---|---|---|
| T-210 | 리프레시 토큰·공통 컴포넌트 | 06 §0, `docs/design/mockups/refresh/README.md` | `docs/design/tokens.ts`(light 교체 완료)를 `apps/mobile/src/ui/tokens.ts`·`apps/web` tokens.css(생성 스크립트)에 반영, `radius.card`·`lineSoft` 추가, Pretendard 고정폭 숫자 유틸, Card(헤어라인·그림자 규칙)·SectionLabel(12px 자간)·ListRow·Button·SegmentedControl·LevelAvatar(브라스 링)·TabBar 갱신. 대비 테스트(토큰 쌍 4.5:1/3:1) 추가. 전 화면 캡처 갱신 | – | P0 |
| T-211 | 클럽 홈·일정 상세 리프레시 | SCR-101·102, refresh/Main·EventDetail | 다음 일정 카드 brand 면 + 아이보리 [참석], 공지 카드(브라스 배지), 랭킹 Top3 카드 행, 내 기록 2칸. 일정 상세 정보 카드 3행·참석 현황 6열 아바타·월례회 도구 2×2·하단 바(+5 XP 브라스). 목업과 나란히 캡처 | T-210 | P0 |
| T-212 | 랭킹·클럽 선택 리프레시 | SCR-301·005a, refresh/Ranking·ClubSelect | 내 순위 ink 카드 + 브라스 링, 순위 행(1위 브라스, 내 행 brandSoft), 증감 색+▲▼. 클럽 선택 카드(엠블럼·최근 배지·다음 일정·확인할 것 배지)·점선 [새 클럽 만들기] | T-210 | P0 |
| T-213 | 골프 스코어카드 화면 리프레시 | SCR-204, refresh/Scorecard | T-048a 구현 화면을 목업대로(요약 카드 큰 타수·버디/파/보기/더블 수, OUT·IN 표, 마크·범례, 합계, [스코어카드 수정]) | T-048a, T-210 | P0 |
| T-214 | 나머지 화면 톤 맞춤 | 06 §4 전 화면 | 기록 탭·경기 입력(족구·골프)·편짜기·조편성·클럽 탭·설정·배드민턴 게임판·코트·큰 화면에 같은 규칙(섹션 라벨·헤어라인 카드·brand 1개·accent 영예만) 적용. 화면별 캡처 | T-210 | P1 |

## M12. 배드민턴 (골프·족구 파일럿과 병행 — 2026-12-13 앞당김)

| ID | 제목 | 근거 | 완료 조건 | 선행 | P |
|---|---|---|---|---|---|
| T-130 | 종목·설정·급수 | FR-I01·I02, SCR-614 | sport_code 확장, club_settings bm_*(마이그레이션), member_grades(RLS), 클럽 만들기 종목 선택, 클럽 설정 경기 방식·급수 편집, 급수 관리 화면 | – | P0 |
| T-131 | core 매칭 | FR-I06 | `packages/core/src/badminton/matchmaking.ts`: 큐(solo/pair/four)→게임, 우선순위(게임 수·대기 시간), 급수 차·실력 균형, 짝·상대 반복 회피, 게임 종류, 연속 제한, 고정 조건, 시드 고정 + TC-CORE-BM-01~12 | – | P0 |
| T-132 | 게임판 스키마·RPC | FR-I03~I10, 04 §6-3 | 테이블·RLS·RPC 전부, dispatch_session(advisory lock), pg_cron 시간 초과 처리, 병합 대상(배열 열 포함), pgTAP(권한·잠금·동시 배정·코트 중복 방지) | T-130, T-131 | P0 |
| T-133 | 게임판 화면(회원·운영진) | SCR-610·612, 목업 BadmintonBoard | 체크인·쉬기·줄 서기 3방식·내 다음 게임·실시간(Realtime), 운영진 코트·대기 관리·수동 편집 | T-132 | P0 |
| T-134 | 코트 게임 화면 | SCR-611, 목업 BadmintonCourt | 코트 인 방식 확인/변경, 점수 실시간, 코트 아웃 확인, 수정 이력, 오프라인 아웃박스 | T-132 | P0 |
| T-135 | 호출·알림 | FR-I07 | `bm.called`·`bm.recall`·`bm.overtime`·`bm.edited` 알림 키, 웹 푸시 | T-132, T-024 | P0 |
| T-136 | 큰 화면·입구 태블릿 | FR-I11, SCR-613, 목업 BadmintonDisplay | Edge `session-display`(토큰), 가로 레이아웃, 호출 깜빡임, 키오스크 모드(이름 눌러 체크인·코트 시작/끝) | T-133 | P1 |
| T-137 | 기록·실력 점수 | FR-I12 | 닫힘 시 Elo 일괄, 재계산, 오늘 기록·급수별 랭킹 | T-132 | P1 |
| T-138 | E2E | FLOW-21 | 체크인 8명 → 자동 매칭 2게임 → 코트 인·점수·아웃 → 수정 권한(체크아웃 전/후·닫힘 후) | T-134 | P0 |

## M13. 동네 검색·모집·가입 관리 (국내 출시 전, P1)

| ID | 제목 | 근거 | 완료 조건 | 선행 | P |
|---|---|---|---|---|---|
| T-140 | 지역·내 동네 | FR-A16, SCR-016 | clubs region_* ·home_place_id(기본 장소, T-020b), profiles.home_region_code, 행정동 코드 시드(법정동→행정동, 시군구 인접 표), 클럽 설정의 지역·장소 입력(검색 선택형), 내 동네 설정(선택 위치 권한) | – | P1 |
| T-141 | 모집 안내 | FR-A26·A27, SCR-407b | club_recruitment, 편집 화면(질문지 빌더 최대 5문항), 공개 전환 시 필수 항목 검사 | T-140 | P1 |
| T-142 | 클럽 찾기·소개 | FR-A16, SCR-012·013, 목업 Discover·ClubIntro | search_clubs RPC(정렬 단계·필터·커서), 목록·소개 화면, 비공개 정보 비노출 pgTAP | T-141 | P1 |
| T-143 | 신청·문의·체험 | FR-A27·A29, SCR-014·015 | join_requests·RPC·제한·자동 삭제(pg_cron), 신청 시트 3종, 내 신청 현황, 알림 키 | T-142, T-024 | P1 |
| T-144 | 가입 관리함 | FR-A28, SCR-407a, 목업 JoinInbox | 탭 3개, 처리 액션, 답변 템플릿, 체험 수락 → 게스트 RSVP, 정식 가입 초대 | T-143 | P1 |
| T-145 | 웹 공개 페이지 | FR-W10 | `/c/{slug}`, `/clubs/{시군구}/{종목}` SSG/ISR, 구조화 데이터, sitemap, 버튼 → 로그인 intent | T-080, T-142 | P1 |

## 보류 (파일럿 결과로 결정)

| ID | 제목 | 근거 | 결정 기준 | P |
|---|---|---|---|---|
| T-110 | 자유게시판 | FR-A20 | 6주차 설문 6번에서 "게시판이 필요하다" 과반이면 설계 문서를 먼저 갱신한 뒤 착수 | P2 (조건부) |
| – | 채팅 | PRD 4.2 | 만들지 않음 (단톡방 병행 원칙) | 범위 밖 |

---

## Cursor에 넘기는 프롬프트 형식 (예)

```
티켓 T-021을 구현해 줘.
- 먼저 AGENTS.md, docs/07_BACKLOG.md의 T-021, 그리고 근거 문서(FR-A05, FLOW-02, SCR-102·402)를 읽어.
- DoD를 모두 만족하고, 테스트를 같은 브랜치에 포함해.
- 문서와 다르게 해야 하면 구현하지 말고 질문으로 남겨.
- 브랜치: feat/T-021-rsvp
```

## Codex에 넘기는 프롬프트 형식 (예)

```
PR feat/T-021-rsvp를 검증해 줘.
- docs/07_BACKLOG.md T-021의 DoD를 항목별로 확인하고 빠진 테스트를 추가해.
- 정원 초과→대기, 대기 자동 승격, 마감 후 응답 거부, 다른 클럽 회원 차단(pgTAP)을 반드시 포함해.
- 전체 테스트를 돌리고 결과를 PR 코멘트로 정리해.
```

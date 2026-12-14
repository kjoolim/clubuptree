# 03. 시스템 아키텍처

- 제품: ClubUpTree (클럽업트리)
- 기준 문서: `01_PRD.md` v0.3(+FR-B27), `02_IA_USER_FLOWS.md`
- 작성일: 2026-12-08 · 가격 정보는 2026년 12월 공개 요금표 기준 (분기마다 재확인)

---

## 1. 전체 구성

```mermaid
graph LR
  subgraph Client
    App[Expo 앱<br/>iOS·Android]
    Web[웹 랜딩<br/>게스트 응답·공유 카드·유니버설 링크]
  end

  subgraph Supabase
    Auth[Auth<br/>카카오·Apple·Google·이메일]
    DB[(Postgres<br/>RLS·RPC·트리거)]
    RT[Realtime<br/>참석 인원·편짜기 동시편집]
    EF[Edge Functions<br/>업로드 URL·편짜기·결제·푸시]
    Cron[pg_cron<br/>정리·대사·알림]
    SS[Supabase Storage<br/>작은 정적 자산]
  end

  subgraph Media
    R2[(Cloudflare R2<br/>사진·영상 원본·썸네일)]
  end

  subgraph External
    Expo[Expo Push]
    RC[RevenueCat<br/>App Store·Play 구독]
    Kakao[Kakao SDK<br/>로그인·공유]
    Sentry[Sentry]
  end

  App --> Auth
  App --> DB
  App --> RT
  App --> EF
  App -- 서명 URL로 직접 PUT/GET --> R2
  Web --> EF
  EF --> DB
  EF -- S3 API 서명 --> R2
  EF --> Expo
  RC -- 웹훅 --> EF
  App --> RC
  App --> Kakao
  App --> Sentry
  Cron --> DB
  Cron --> EF
```

### 1.1 설계 원칙
| 원칙 | 적용 |
|---|---|
| 데이터 규칙은 DB에 | 권한은 RLS, 정합성은 제약조건·트리거, 점수 계산은 서버 함수. 앱은 화면에만 집중 |
| 계산 로직은 순수 함수로 | 레이팅·핸디캡·편짜기·XP·용량 계산은 `packages/core`의 의존성 없는 TypeScript 함수로 작성하고, 앱(미리보기)과 Edge Function(확정 계산)이 같은 코드를 쓴다 → Codex가 단위 테스트하기 쉬움 |
| 재계산 가능 | 레이팅·XP는 '이벤트 로그 → 집계' 구조. 확정 경기를 고치면 해당 시점부터 다시 계산 |
| 미디어는 서버를 거치지 않는다 | 서명 URL로 앱 ↔ R2 직접 전송 |
| 공급자 교체 가능 | 스토리지(`StorageProvider`), 푸시(`PushProvider`), 결제(`BillingProvider`)를 인터페이스 뒤에 둔다 |
| 글로벌 기본값 | UTC 저장, i18n 키, 통화 코드, 단위 설정 |

---

## 2. 기술 스택 (확정)

| 영역 | 선택 | 이유 |
|---|---|---|
| 앱 프레임워크 | Expo (최신 SDK) + React Native + TypeScript, react-native-web. **1차 웹 빌드(PWA)**, 2차 Development Build로 iOS·Android | 한 코드로 세 플랫폼 (15장) |
| 라우팅 | Expo Router (파일 기반) | `02_IA` 라우트 표와 1:1 매칭 |
| 서버 상태 | TanStack Query | 캐시·재시도·오프라인 재동기화 |
| 클라이언트 상태 | Zustand | 선택 클럽, 편짜기 임시 상태 등 |
| 폼·검증 | react-hook-form + zod | zod 스키마를 `packages/core`에 두고 서버와 공유 |
| 리스트 | @shopify/flash-list | 랭킹·앨범 그리드 성능 |
| 드래그 | react-native-gesture-handler + reanimated | 편짜기·조편성·홈 블록 순서 |
| 이미지 | expo-image (표시·캐시), expo-image-manipulator (압축·리사이즈) | FR-G04 |
| 오프라인 큐 | `KeyValueStore` 어댑터 + 자체 아웃박스 (웹: IndexedDB, 네이티브: MMKV) | 경기 입력 임시 저장 (NFR-06) |
| 다국어 | i18next + react-i18next + expo-localization | ko 기본, en |
| 푸시 | 웹: Web Push(VAPID) + 서비스 워커 / 네이티브: expo-notifications + Expo Push Service | `PushProvider`로 발송 통합 |
| 인앱 구독 | RevenueCat (react-native-purchases) | 스토어 두 곳 영수증 검증·웹훅 통합 (FR-G15) |
| 로그인 | Supabase Auth (Apple, Google, 이메일 OTP) + 카카오(OIDC) | 카카오는 직접 OIDC + Edge `kakao-oidc` + `signInWithIdToken` (5.1) |
| 오류 추적 | Sentry (sentry-expo) | NFR-07 |
| 백엔드 | Supabase (Postgres 15+, Auth, Realtime, Edge Functions(Deno), pg_cron, Storage) | |
| 미디어 저장 | Cloudflare R2 (S3 호환) | 전송(egress) 요금 없음, 아래 4장 |
| 웹 랜딩 | Next.js (정적 위주) on Vercel 또는 Cloudflare Pages | 게스트 응답(SCR-507), 공유 카드 OG 이미지, `apple-app-site-association`·`assetlinks.json` |
| 테스트 | Jest + RNTL (앱), Vitest (`packages/core`), pgTAP (RLS·DB 함수), Maestro (E2E) | `08_TEST_PLAN.md` |
| CI/CD | GitHub Actions + EAS Build/Submit/Update | |

---

## 3. 저장소 구조 (모노레포)

```
clubuptree/
├─ apps/
│  ├─ mobile/                 # Expo 앱
│  │  ├─ app/                 # Expo Router 라우트 (02_IA 라우트 표 그대로)
│  │  │  ├─ (auth)/           # onboarding, login, setup-profile
│  │  │  ├─ (tabs)/           # home, record, rank, club
│  │  │  ├─ event/[id]/       # index, teams, groups, attendance, bulk-results
│  │  │  ├─ match/  rules/  bylaws/  album/  storage/ ...
│  │  ├─ src/
│  │  │  ├─ features/         # 기능 단위 폴더 (events, matches, teams, rules, bylaws, media, billing, gamification, club-home)
│  │  │  │   └─ <feature>/{api.ts, hooks.ts, components/, screens/}
│  │  │  ├─ ui/               # 디자인 시스템 컴포넌트 (06_DESIGN_SYSTEM)
│  │  │  ├─ lib/              # supabase client, i18n, storage provider, outbox, analytics
│  │  │  └─ locales/{ko,en}/*.json
│  │  └─ app.config.ts
│  └─ web/                    # Next.js 랜딩·게스트·공유
├─ packages/
│  ├─ core/                   # 순수 TS 도메인 로직 (의존성 0)
│  │  ├─ rating/elo.ts        # 족구 개인 Elo
│  │  ├─ rating/handicap.ts   # 골프 클럽 핸디캡
│  │  ├─ teams/balance.ts     # 자동 편짜기·조편성
│  │  ├─ gamification/xp.ts   # XP·레벨·배지 판정
│  │  ├─ media/quota.ts       # 용량 계산·플랜 한도
│  │  ├─ rules/search.ts      # 초성 변환·동의어 정규화
│  │  ├─ sports/              # 종목 모듈 인터페이스 + golf, jokgu
│  │  └─ schemas/             # zod 스키마 (앱·서버 공유)
│  └─ config/                 # eslint, tsconfig 공통
├─ supabase/
│  ├─ migrations/             # SQL (04_DATA_MODEL 기준)
│  ├─ functions/              # Edge Functions (05_API 기준)
│  │  └─ _shared/             # packages/core를 빌드 스크립트로 복사 (Deno용)
│  ├─ seed/                   # 공식 규칙 요약, 배지, 템플릿, 파일럿 클럽
│  └─ tests/                  # pgTAP
├─ docs/                      # 00~09 문서
├─ AGENTS.md                  # Cursor·Codex 공통 작업 규칙 (5단계에서 작성)
└─ .cursor/rules/
```

> `packages/core`는 Node·Deno·React Native 어디서나 돌아가야 하므로 **외부 라이브러리·플랫폼 API를 쓰지 않는다**. 날짜도 숫자(epoch ms)로 받는다.

---

## 4. 미디어 스토리지 설계 (FR-G)

### 4.1 공급자 비교 (2026-12 공개 요금 기준)

| 항목 | Supabase Storage (Pro 플랜 포함분 사용) | Cloudflare R2 |
|---|---|---|
| 저장 | 100GB 포함, 이후 GB당 $0.021/월 | 10GB/월 무료, 이후 GB당 $0.015/월 |
| 전송(다운로드) | 조직 전체 250GB 포함(비캐시), 이후 GB당 $0.09 · 캐시 전송은 GB당 $0.03 | **무료** |
| 요청 | 별도 과금 없음 | 쓰기 100만 건 무료 후 백만 건당 $4.50, 읽기 1,000만 건 무료 후 백만 건당 $0.36 |
| 권한 연동 | Supabase RLS와 바로 연결 | Edge Function이 서명 URL 발급 |
| 이어올리기 | TUS 지원 | S3 멀티파트 업로드 |

**결론**: 사진첩은 "한 번 올리고 여러 번 보는" 구조라 비용의 대부분이 **전송량**에서 나온다. 전송 요금이 없는 **R2를 미디어 기본 저장소**로 쓰고, Supabase Storage는 아바타·엠블럼 같은 작은 정적 자산에만 쓴다. 두 공급자 모두 `StorageProvider` 인터페이스 뒤에 두어 교체 가능하게 한다.

### 4.2 원가 추정 (클럽 1곳, 회원 100명 가정)

| 항목 | 가정 | 월 증가량 |
|---|---|---|
| 사진 | 월 300장 × 압축 후 약 0.5MB + 썸네일 2종 약 0.05MB | 약 165MB |
| 영상 | 월 20개 × 60초 720p 약 30MB | 약 600MB |
| 합계 | | **약 0.75GB/월 → 1년 약 9GB** |

- R2 저장비: 9GB × $0.015 ≈ **월 $0.14** (1년 차 말 기준). 전송비 0.
- 읽기 요청: 회원 100명 × 하루 썸네일 100장 × 30일 = 30만 건 → 무료 범위.
- 즉, **클럽당 실제 원가는 매우 작다**. 플랜 가격은 원가가 아니라 '가치'(영상·원본 화질·장기 보관)와 스토어 수수료를 기준으로 정한다. 비용 위험은 소수의 과다 사용 클럽(영상 대량 업로드)에서 오므로 FR-G17 보호 장치가 중요하다.

### 4.3 용량 플랜 초안 (가격은 가설, 서버 설정값)

| 플랜 | 클럽 용량 | 영상 | 원본 화질 | 월 가격(가설) |
|---|---|---|---|---|
| Free | 5GB | 60초·200MB까지 | ✗ | 0원 |
| Plus | 50GB | 3분 | ✓ | 2,900원 |
| Pro | 200GB | 10분 | ✓ | 7,900원 |
| 추가 용량 | +50GB 단위 | | | 1,900원 |

- 파일럿 기간: 결제 OFF, 사용량 측정·한도만 ON (PRD 4.2 예외 조항)
- 스토어 수수료와 국가별 외부 결제 규정은 출시 직전에 국가별로 재확인 → 가격표는 `plans` 테이블 값으로 관리해 앱 업데이트 없이 변경

### 4.4 버킷과 키 규칙
| 버킷 | 공개 여부 | 키 형식 |
|---|---|---|
| `media-private` (R2) | 비공개 | `clubs/{clubId}/albums/{albumId}/{mediaId}/{variant}.{ext}` · variant = `orig`, `lg`(2048), `th`(400) |
| `public-assets` (Supabase Storage) | 공개 읽기 | `avatars/{userId}/{hash}.webp`, `clubs/{clubId}/emblem/{hash}.webp`, `clubs/{clubId}/cover/{hash}.webp` |

- 조회: 비공개 미디어는 Edge Function이 발급한 **읽기 서명 URL(1시간)** 사용. 앱은 목록 단위로 URL을 한꺼번에 받아 캐시한다.
- 썸네일: 업로드 시 **앱에서 `lg`와 `th`를 함께 만들어 올린다** (서버 이미지 처리 비용 0). 영상은 앱에서 첫 프레임 썸네일 생성.

### 4.5 업로드 시퀀스 (FLOW-10 구현 상세)
1. 앱: 압축·EXIF 제거·SHA-256 해시 계산 → `POST /media-upload-init`
2. Edge Function (트랜잭션):
   - 권한(클럽 회원), 파일 형식·크기 상한(플랜별), 1인 일일 한도, 중복 해시 확인
   - `storage_usage`에서 `used + reserved + 요청량 ≤ quota` 확인 → `reserved += 요청량`, `upload_reservations` 생성(만료 15분)
   - variant별 **PUT 서명 URL(10분)** 발급
3. 앱: R2로 직접 PUT (동시 3개), 실패 파일만 재시도
4. 앱: `POST /media-upload-complete` (reservationId, 성공 목록)
5. Edge Function: R2 `HEAD`로 실제 크기 확인 → `media` 상태 `ready`, `reserved -= 예약량`, `used += 실제량` → 임계치(80·95·100%) 넘으면 알림
6. pg_cron(10분마다): 만료된 예약 해제, 고아 객체(예약 없이 올라온 파일) 삭제 대상 표시
7. pg_cron(매일 04:00 KST): R2 목록과 `media` 합계 대사(reconcile), 차이가 있으면 보정·관리자 알림 (FR-G10)

### 4.6 외부 스토리지 연결 (P2)
- Google Drive / OneDrive OAuth 연결 → 원본은 클럽 계정의 지정 폴더에 업로드, ClubUpTree에는 `th`·`lg`만 저장
- 토큰은 서버(Edge Function)에서만 보관·갱신. 앱에는 노출하지 않는다

---

## 5. 인증·권한

### 5.1 로그인
| 수단 | 노출 | 비고 |
|---|---|---|
| 카카오 | 한국 로캘 1순위 | 카카오 OpenID Connect를 앱이 직접 돌리고 Supabase `signInWithIdToken({ provider: 'kakao' })`로 세션을 만든다(아래 흐름). 닉네임·프로필 사진만 쓴다 |
| Apple | iOS 필수 | 소셜 로그인을 제공하므로 스토어 정책상 필요 |
| Google | 전체 | |
| 이메일 OTP | 해외·기타 | 비밀번호 없음 |

**카카오 로그인 흐름 (FR-A00, SCR-003)**
- 왜 직접 하나: Supabase Auth의 Kakao 제공자(`signInWithOAuth`)는 서버에서 scope `account_email profile_image profile_nickname`을 고정으로 요청한다(supabase/auth `internal/api/provider/kakao.go`). 카카오 앱이 비즈 앱이 아니면 `account_email` 동의 항목이 "권한 없음"이라 KOE205로 로그인이 막힌다. 그래서 카카오 인가·코드 교환은 우리가 하고, Supabase에는 카카오 id_token만 넘긴다. GoTrue의 id_token 로그인은 `kakao`를 지원한다(issuer `https://kauth.kakao.com`, JWKS 서명 검증, `aud`가 Supabase Kakao 제공자의 Client ID와 같아야 함).
- 요청 scope: `openid,profile_nickname,profile_image,account_email` (v0.9, FR-A34). 카카오 앱은 **개인 개발자 비즈 앱**으로 전환하고 동의항목 '카카오계정(이메일)'을 **필수 동의**로 둔다. Supabase Kakao 제공자의 "이메일 없는 사용자 허용"(`email_optional`)은 기존 이메일 없는 계정 때문에 켜 둔 채로, 이메일 확인은 앱 단계(아래 5.1a)에서 강제한다.
- Edge `kakao-oidc`의 `exchange`는 코드 교환 뒤 카카오 사용자 정보 API로 `kakao_account.is_email_valid`·`is_email_verified`를 확인해 id_token과 함께 `email_verified`(둘 다 참일 때만 true)를 돌려준다. 카카오 access token은 앱에 넘기지 않는다.
- 순서 (웹앱):
  1. 앱이 `state`·`nonce`(32바이트 난수)를 만들어 같은 탭 sessionStorage에 둔다 (`src/lib/platform/kakaoRedirect.web.ts`).
  2. Edge `kakao-oidc`(`action: authorize`)가 카카오 인가 주소를 돌려준다. 카카오에는 `sha256(nonce)` hex를 보낸다.
  3. 카카오가 `{지금 열린 origin}/auth/kakao?code&state`로 돌려보낸다. 앱은 `state`를 비교한다. 콜백 주소는 `EXPO_PUBLIC_SITE_URL`이나 Supabase Site URL이 아니라 `window.location.origin`에서 만든다(state·nonce가 그 origin의 sessionStorage에 있음). 그 주소는 카카오 Redirect URI와 `KAKAO_REDIRECT_URIS` 양쪽에 정확히 등록돼 있어야 한다.
  4. Edge `kakao-oidc`(`action: exchange`)가 Client Secret으로 코드를 교환해 **id_token만** 돌려준다(카카오 access·refresh token은 앱에 넘기지 않음).
  5. 앱이 `signInWithIdToken({ provider: 'kakao', token, nonce })`를 부른다. nonce는 해시 전 원래 값이고, GoTrue가 `sha256(nonce)`를 id_token의 `nonce`와 비교한다.
- Client Secret·REST API 키·허용 Redirect URI는 Edge Function secrets(`KAKAO_CLIENT_SECRET`, `KAKAO_REST_API_KEY`, `KAKAO_REDIRECT_URIS`)에만 둔다. 웹 번들에는 넣지 않는다. Edge는 `KAKAO_REDIRECT_URIS`에 없는 `redirect_uri`를 거절한다.
- 카카오 디벨로퍼스 위치(콘솔 개편 후): REST API 키·**리다이렉트 URI**·**클라이언트 시크릿**은 모두 **[앱] > [플랫폼 키] > [REST API 키]** 에 있다. 리다이렉트 URI는 거기 등록한 값과 `KAKAO_REDIRECT_URIS`(쉼표 구분)가 정확히 같아야 한다. 동의항목(`profile_nickname`, `profile_image`, `account_email`)과 OpenID Connect 활성화는 카카오 로그인 설정에서 켠다.
- secrets가 하나라도 비면 `kakao-oidc`는 503 `KAKAO_NOT_CONFIGURED`를 돌려주고 함수 로그에 빈 secret **이름만** 남긴다. `deploy-dev` 워크플로 마지막 단계(`scripts/smoke-kakao-oidc.sh`)가 authorize를 호출해 이 경우 워크플로를 실패시킨다.
- `kakao-oidc`는 로그인 전에 불리므로 `verify_jwt = false`(`supabase/config.jsonc`)다. 하는 일은 인가 주소 만들기와 1회용 코드 교환뿐이다.
- supabase-js의 URL 세션 감지(`detectSessionInUrl`)는 `/auth/kakao`를 건너뛴다. 그 주소의 `code`·`error`는 카카오 값이다.
- 2차 네이티브: 카카오 Redirect URI는 http(s)만 되므로 리다이렉트 흐름을 쓰지 않는다. 카카오 네이티브 SDK로 id_token을 받아(nonce 전달) 같은 `signInWithIdToken`을 부른다. 그때까지 네이티브 `kakaoRedirect`는 `supported: false`다.
- 같은 카카오 회원은 OAuth로 만든 기존 계정과 id_token 로그인 계정이 같은 identity(`provider = kakao`, `provider_id` = 카카오 회원번호 = id_token `sub`)로 이어진다.

### 5.1a 이메일로 한 계정 (FR-A34)
- 기준: `auth.users.email`(소문자) + `email_confirmed_at`이 있는 것이 '인증된 이메일'이다. 계정 1개당 1개.
- **1단계 — Supabase 자동 연결을 먼저 쓴다.** GoTrue는 로그인한 identity의 이메일이 인증된 상태이고 같은 인증된 이메일의 사용자가 이미 있으면 그 사용자에 identity를 붙인다. Google(`email_verified`)·이메일 OTP는 그대로 해당된다.
- **카카오 id_token의 이메일 (T-010d 확인 결과, GoTrue v2.199.0):** GoTrue는 카카오 id_token의 `email`을 **항상 인증된 것으로** 저장하고(`identity_data.email_verified: true`), 같은 이메일 사용자가 있으면 1단계 자동 연결을 한다. 카카오가 미인증이라고 하는 이메일도 그렇다. 그래서 `kakao-oidc` `exchange`가 막는다:
  - 사용자 정보 API로 `is_email_valid && is_email_verified`를 확인해 `kakao_email_checks`(service role 전용)에 남긴다.
  - **미인증인데 같은 이메일의 다른 계정이 있으면**(이 카카오 회원이 아직 그 계정에 연결돼 있지 않을 때) id_token을 주지 않고 409 `EMAIL_LINK_REQUIRED`(`details.providers`·`email`)를 돌려준다. 앱은 `/account-link`로 가서 기존 수단으로 로그인한 뒤 `linkIdentity`로 연결한다(`exchange`에 `link: true` + 사용자 JWT).
  - 미인증·이메일 없음이어도 충돌이 없으면 로그인은 그대로 된다(1차는 막지 않음). `account_status`는 `kakao_email_checks`를 보고 '이메일 미확인'으로 표시한다.
  - **남는 한계:** 충돌이 없을 때 GoTrue는 그 미인증 이메일을 `auth.users.email`·`email_confirmed_at`에 인증된 것으로 저장한다. 나중에 같은 이메일로 이메일 OTP·Google 로그인하면 이 계정에 자동 연결된다. 2차 `/verify-email`(SCR-012a)에서 인증번호로 확인할 때까지 남는다.
- **2단계 — 앱 단계 확인 (`account_status` RPC, 로그인 직후 매번):**
  - 이메일 없음·미인증 → **1차는 막지 않는다**(자동 연결만 안 함, 내 정보에 '이메일 미확인'). 2차(P1): `/verify-email`(SCR-012a) — `updateUser({ email })` → 인증번호 확인(`verifyOtp type: 'email_change'`).
  - 확인하려는 이메일을 이미 다른 계정이 인증해 쓰고 있음 → `/account-link`(SCR-012b): 기존 계정의 수단으로 로그인 → 기존 계정 세션에서 `linkIdentity`로 새 수단 연결 → 새로 생긴 빈 계정은 Edge `account-cleanup`(service role)이 지운다. **빈 계정**(클럽·기록·명부 연결 없음)만 지우고, 데이터가 있으면 지우지 않고 운영 문의로 안내한다.
- 계정 병합(데이터가 있는 두 계정 합치기)은 하지 않는다. 명부 회원 연결(FR-A21, `merge_member_references`)과는 별개다.
- 로그인 수단 연결·해제: `linkIdentity`·`unlinkIdentity`(Supabase Auth **Manual Linking** 켜야 함, 로컬은 `config.jsonc` `enable_manual_linking`). 마지막 1개는 막는다(앱은 버튼 비활성, 서버는 GoTrue `single_identity_not_deletable`).
- 자동 연결이 안 돼 새 계정이 생긴 경우(로그인 직후 `account_status.conflict`): 연결할 identity가 이 새 계정에 붙어 있으므로 **먼저** `account-cleanup`으로 빈 새 계정을 지우고 로그아웃한 뒤 기존 수단으로 로그인 → 다시 그 수단으로 `linkIdentity`.
- 이메일은 RLS상 본인만 읽는다(`auth.users`는 클라이언트에서 직접 못 읽고, 본인 이메일은 세션의 user 객체로만). `profiles`에 이메일을 복사하지 않는다.
- 설정 안 된 수단은 버튼을 숨긴다: `EXPO_PUBLIC_AUTH_PROVIDERS=kakao,email`(쉼표, 기본값). Google은 콘솔·Supabase 설정 후 `google`을 추가한다.

### 5.2 권한 모델
- 역할: `owner` / `admin` / `member` (클럽 단위, `club_members.role`)
- 편짜기 권한(FR-B27): `club_settings.team_making_policy` = `admins_only` | `admins_and_facilitators` | `all_members` + `event_facilitators`(일정별) / `club_facilitators`(상시)
- 모든 권한 판정은 Postgres 함수로 통일: `is_club_member(club)`, `is_club_admin(club)`, `can_make_teams(event)`, `can_pay_for_club(club)` → RLS와 Edge Function이 같은 함수를 호출

### 5.3 서버만 쓸 수 있는 데이터
`player_ratings`, `rating_events`, `xp_events`, `club_members.xp/level`, `storage_usage`, `club_subscriptions`, `audit_logs` → 클라이언트 쓰기 정책 없음. `security definer` 함수와 Edge Function(service role)만 변경.

---

## 6. 핵심 도메인 로직 배치

| 로직 | 위치 | 실행 시점 |
|---|---|---|
| 족구 Elo 갱신 | DB 함수 `apply_match_rating(match_id)` (`packages/core/rating/elo.ts`와 같은 공식, 테스트 케이스 공유) | 경기 `confirmed` 전환 트리거 |
| 골프 클럽 핸디캡 | DB 함수 `recompute_handicap(club, user, kind)` | 라운드 확정·수정 시 |
| 레이팅 전체 재계산 | DB 함수 `rebuild_ratings(club, sport, from_ts)` | 확정 경기 수정·삭제 시, 관리자 수동 |
| 자동 편짜기 | Edge Function `teams-balance` (core `balance.ts`) | 운영진 요청 시. 앱도 같은 함수로 즉시 미리보기 |
| XP·레벨·배지 | DB 트리거 → `xp_events` 적재 → `award_xp()` | 참석 응답·출석·경기 확정·확인 |
| 48시간 자동 확정 | pg_cron 15분마다 `auto_confirm_matches()` | |
| 시즌 종료 | pg_cron 매일 `close_due_seasons()` | |
| 푸시 발송 | `notifications` insert → Edge Function `push-dispatch` (pg_cron 1분 / DB 웹훅) | 방해금지 시간이면 `scheduled_at` 이연 |
| 규칙 검색 | Postgres 전문검색 + `pg_trgm` + 초성 컬럼 + 동의어 테이블, RPC `search_rules()` | |

### 6.1 자동 편짜기 알고리즘 (`teams/balance.ts`)
- 입력: 선수 목록(실력 점수, 최근 N경기 같은 팀 기록), 팀 수 k, 고정 조건(같은 팀/다른 팀), 시드
- 1단계: 실력 순 정렬 → 스네이크 드래프트로 초기 배치 (고정 조건 우선 반영)
- 2단계: 지역 탐색 — 두 팀 간 1:1 교환을 시도해 비용이 줄면 채택, 개선이 없을 때까지 반복 (최대 500회)
- 비용 = 팀 평균 실력 표준편차 × w1 + '최근 같은 팀' 중복 쌍 수 × w2 + 고정 조건 위반 × ∞
- 같은 입력 + 같은 시드 → 같은 결과 (테스트 가능). [다시 섞기]는 시드만 바꾼다
- 배치 중(경기 수 부족) 선수는 클럽 평균 점수로 간주

### 6.2 동시 편집 (편짜기)
- `team_assignments`에 `version` 컬럼. 저장 시 `version` 일치 여부 확인(낙관적 잠금) → 불일치하면 "다른 사람이 먼저 수정했어요. 새로 불러올까요?"
- Realtime 채널 `event:{id}:teams`로 편집 중인 사람 표시(Presence)

---

## 7. 오프라인·동기화
- 경기 입력·참석 응답은 **아웃박스 패턴**: 로컬(MMKV)에 `{id: uuid, type, payload, createdAt}` 저장 → 온라인 시 순서대로 전송
- 서버 API는 **멱등키**(클라이언트 uuid)를 받아 중복 전송을 무시
- 충돌(예: 이미 운영진이 같은 경기를 입력) 시 서버 응답 `409 DUPLICATE_MATCH` → 앱이 "이미 기록된 경기예요" 안내

---

## 8. 알림 파이프라인
```
이벤트 발생(트리거) → notifications 행 생성(수신자별, 묶음키 포함)
 → push-dispatch: 방해금지·사용자 설정 확인 → 묶음 처리 → Expo Push 전송 → 결과 기록
 → 실패 토큰(DeviceNotRegistered) 정리
```
- 수신자 설정: `notification_prefs` (키별 on/off, 방해금지 시간대, 타임존)

---

## 9. 결제·구독 (FR-G14~G16)
- 결제 주체는 **클럽**. 구매자는 Owner 또는 지정 결제자(`can_pay_for_club`)
- RevenueCat: `app_user_id` = 결제자 user id, 구매 시 `subscriber attributes`에 `club_id` 기록
- RevenueCat 웹훅 → Edge Function `billing-webhook` → `club_subscriptions` 갱신 → `storage_usage.quota_bytes` 재계산
- 앱 화면의 구독 상태는 항상 서버 값 기준 (NFR-12)
- 결제 실패 → 7일 유예(`grace_until`) → 무료 한도로 전환, 초과분은 업로드만 차단 (FR-G16)
- 웹 결제(국내 PG)는 `BillingProvider` 추가 구현으로 대응. 출시 국가별 스토어 정책 확인 후 활성화

---

## 10. 환경·배포

| 환경 | Supabase 프로젝트 | R2 버킷 | 앱 빌드 | 용도 |
|---|---|---|---|---|
| local | `supabase start` (Docker) | MinIO(로컬 S3) 또는 R2 dev 버킷 | dev build | 개발 |
| staging | `clubuptree-stg` | `*-stg` | EAS preview (내부 배포) | Codex E2E, 파일럿 리허설 |
| production | `clubuptree-prd` | `*-prd` | EAS production | 파일럿·출시 |

- 비밀값: Supabase Vault / Edge Function secrets (R2 키, RevenueCat 웹훅 서명키, Expo 액세스 토큰). 앱 번들에는 anon key와 공개 URL만
- DB 변경은 마이그레이션 파일로만 (`supabase db diff`). 운영 DB 직접 수정 금지
- 앱 업데이트: JS 변경은 EAS Update(OTA), 네이티브 변경은 스토어 배포

---

## 11. 관측·운영
| 항목 | 도구 | 기준 |
|---|---|---|
| 앱 오류 | Sentry | 크래시율 1% 미만 (NFR-07) |
| API 오류·지연 | Edge Function 로그 + Sentry | p95 800ms 미만 |
| DB | Supabase 대시보드, 느린 쿼리 | 주요 쿼리 인덱스 필수 |
| 스토리지 원가 | 일일 대사 작업 결과 → `admin_cost_daily` | 예산 초과 알림 (NFR-11) |
| 제품 지표 | 이벤트 로그(`analytics_events`) → 주간 집계 | PRD 9장 KPI |

---

## 12. 보안·개인정보 체크
- RLS를 모든 테이블에 켠다 (예외 없음). 새 테이블 생성 시 RLS 테스트(pgTAP) 동반 필수
- 서명 URL은 짧게(업로드 10분, 읽기 1시간), 버킷은 비공개
- 업로드 파일 형식은 확장자가 아니라 **매직 바이트**로 재확인 (complete 단계에서 R2 `GET` range 0~16바이트)
- EXIF 위치정보 제거(앱) + 서버에서 표본 검사
- 계정 삭제(T-090): 요청 즉시 세션·푸시 중단·표시 "탈퇴한 회원"(7일 유예 취소 가능). 7일 뒤 Edge `account-delete-worker`가 익명화 마무리와 auth 삭제. 경기·출석·회비 행은 남김. 본인 업로드 미디어·프로필 사진은 **삭제**(클럽 귀속 없음, 1차). 앨범 스키마 전이면 아바타 경로 비움 훅만
- 감사 로그: 확정 경기 수정, 역할 변경, 회칙 개정, 결제 상태 변경

---

## 13. 결정 기록 (ADR 요약)
| # | 결정 | 대안 | 이유 |
|---|---|---|---|
| ADR-01 | Expo + Supabase | Flutter + Firebase | 사용자 결정. TS 단일 언어, SQL·RLS로 권한 명확 |
| ADR-02 | 미디어는 R2 | Supabase Storage 단일 | 전송 요금 0, 사진첩 특성상 전송 비중이 큼 |
| ADR-03 | 계산 로직은 `packages/core` 순수 함수 | DB 함수만 / 서버만 | 앱 미리보기와 서버 확정이 같은 결과, 테스트 용이 |
| ADR-04 | 레이팅은 이벤트 로그 + 재계산 | 누적값만 저장 | 확정 경기 수정·이의제기 대응 |
| ADR-05 | 구독은 RevenueCat | 스토어 직접 연동 | iOS·Android 영수증·웹훅 통합, 개발량 감소 |
| ADR-06 | 웹 랜딩 별도(Next.js) | Expo Web | 게스트 응답·OG 이미지·유니버설 링크 파일을 가볍게 제공 |
| ADR-07 | **1차 웹앱(PWA), 2차 네이티브** | 처음부터 네이티브 | 파일럿은 설치 없는 카톡 링크 진입·즉시 배포가 중요. iPhone 웹 푸시는 홈 화면 추가가 필요하므로 알림 단계화(FR-A18)로 보완하고, 전환 조건(PRD 4.3) 충족 시 같은 코드로 스토어 출시 |
| ADR-08 | **웹앱 호스팅은 Vercel** (GitHub Actions에서 빌드 → `vercel deploy --prebuilt`) | Cloudflare Pages, Firebase Hosting, Netlify | 서울 `icn1` 엣지로 한국 3사 모두 한 자리 ms, PR 미리보기가 매끄러움. Cloudflare는 커스텀 도메인 시 KT가 LA로 우회하는 보고, Netlify는 무료 플랜이 서울 밖. 파일럿(수익 없음)은 Hobby, 회비 결제·광고가 붙으면 Pro로 전환(Hobby 약관은 비상업 전용). 상세는 15.6 |

---

## 14. 웹사이트 (apps/web, PRD W 섹션)
- **역할**: 앱 보조. 초대·공유 링크 착지, 게스트 응답, 공유 카드 이미지, 앱 링크 검증 파일, 약관·개인정보·지원, 웹 계정 삭제 요청, 소개 랜딩. 회원 관리 웹앱이 아니다
- **구성**: Next.js 정적 생성 + 동적 페이지 4종(`/i`, `/e·/m`, `/g`, `/account/delete`)만 서버 렌더링. Supabase는 anon 키로 공개 RPC(`preview_invite`, 공유 미리보기)만 호출, 계정 삭제는 로그인 후 Edge Function 호출
- **도메인**: 앱 이름 도메인 하나(예: `clubuptree.app`)에 앱 링크를 연결. `/.well-known/apple-app-site-association`과 `/.well-known/assetlinks.json`은 HTTPS로, 리다이렉트 없이 제공해야 한다 (www ↔ 루트 리다이렉트 주의)
- **호스팅**: Vercel 또는 Cloudflare Pages. 다국어는 `/en/...` 경로
- **작업량 가늠**: 페이지 10개 안팎, 앱 개발과 병행해 1~1.5주

---

## 15. 웹앱 먼저 · 네이티브 나중 (ADR-07)

### 15.1 배포 구성 (1차)
| 주소 | 내용 | 기술 |
|---|---|---|
| `https://<도메인>` | 소개·정책·초대 착지·공유 미리보기·OG 이미지·계정 삭제 (14장) | Next.js (`apps/web`) |
| `https://app.<도메인>` | **회원이 쓰는 앱 자체** (PWA) | Expo 웹 빌드 (`apps/mobile`, `expo export -p web`), 정적 호스팅 + SPA 라우팅 |

- **도메인은 구매 후 설정.** 파일럿은 Vercel 기본 URL(`*.vercel.app`)만 쓴다. `EXPO_PUBLIC_WEB_URL`·`NEXT_PUBLIC_SITE_URL`에 미소유 도메인(예: `clubuptree.app`)을 기본값으로 넣지 않는다.
- 초대 흐름: 카톡 카드 → `<도메인>/i/{code}` (미리보기, OG) → [바로 시작] → `app.<도메인>/invite/{code}`
- 2차 네이티브 출시 후에는 같은 `/i/{code}` 링크가 앱이 설치된 기기에서 앱으로 바로 열린다(유니버설 링크·앱 링크). 링크 형식은 바꾸지 않는다.

### 15.2 플랫폼 어댑터 (`apps/mobile/src/lib/platform/`)
| 어댑터 | 웹 (1차) | 네이티브 (2차) |
|---|---|---|
| `KeyValueStore` (아웃박스·설정) | IndexedDB (idb-keyval) | MMKV |
| `PushRegistrar` (구독 등록) | 서비스 워커 + `PushManager.subscribe`(VAPID 공개키) → `push_tokens.platform='web'`에 구독 JSON 저장 | expo-notifications 토큰 |
| `AuthProvider` | Google·Apple: Supabase OAuth 리다이렉트, 카카오: 직접 OIDC 리다이렉트 + `signInWithIdToken`(5.1, `kakaoRedirect`), 이메일 OTP | 카카오 네이티브 SDK·Apple 네이티브 로그인 + Supabase `signInWithIdToken` |
| `ImageProcessor` | Canvas로 리사이즈·재인코딩(EXIF 자동 제거), HEIC는 브라우저가 지원하면 변환, 아니면 원본 거부 안내 | expo-image-manipulator |
| `Share` | Kakao JS SDK 공유, 안 되면 Web Share API, 그다음 링크 복사 | Kakao 네이티브 공유 |
| `QrScanner` | 카메라 권한 + BarcodeDetector(없으면 JS 디코더) | expo-camera |
| `InstallPrompt` | Android `beforeinstallprompt`, iPhone 그림 안내, 카톡 인앱 브라우저 감지 시 외부 브라우저 열기 안내 (FR-A17) | 없음 |
- `Platform.OS === 'web'` 분기는 어댑터 파일 안에서만 쓴다 (`*.web.ts` / `*.native.ts` 파일 분리 권장)

### 15.3 푸시 발송 변경
- `push_tokens.platform`에 `'web'` 추가, `token`에는 웹 푸시 구독 JSON의 endpoint, 별도 열 `web_keys jsonb`(p256dh, auth)
- `push-dispatch`는 플랫폼별 `PushProvider`(Expo Push / Web Push VAPID)로 나눠 보낸다. 410 Gone 응답 구독은 삭제
- VAPID 비공개 키는 Edge Function secrets
- 운영진 화면에 "알림을 받을 수 있는 회원 n명 / 전체 m명" 표시 (FR-A18)

### 15.4 서비스 워커
- 캐시: 앱 화면 자산(JS·CSS·폰트·아이콘)만 캐시. API 응답은 캐시하지 않는다(TanStack Query가 관리)
- 오프라인: 앱 화면은 열리고, 쓰기는 아웃박스에 쌓인다. 백그라운드 동기화는 지원 브라우저에서만 쓰고, 없으면 다음 실행 때 전송
- 업데이트: 새 버전 감지 → "새 버전이 있어요 [새로고침]" 안내, 경기 입력 중에는 띄우지 않는다

### 15.5 2차 네이티브 전환 시 할 일
1. EAS Build 설정, 카카오·Apple 네이티브 로그인 어댑터, expo-notifications 등록
2. 유니버설 링크·앱 링크 검증 파일 활성화 (14장)
3. 스토어 등록(개인정보 라벨·데이터 안전·계정 삭제 웹 링크)
4. 결제: 앱 안에서는 스토어 인앱 구독, 웹앱은 웹 결제 유지 (`BillingProvider` 두 구현)

### 15.6 웹앱 호스팅 (ADR-08, Vercel)
**주소.** 파일럿은 Vercel 기본 주소 `https://<프로젝트>.vercel.app` 하나만 쓴다. 커스텀 도메인 `app.<도메인>`(15.1)은 도메인을 정한 뒤 CNAME으로 붙이고, 붙인 뒤 KT 회선에서 `x-vercel-id`가 `icn1`로 시작하는지 확인한다.

**배포 흐름** (`.github/workflows/deploy-web.yml`)
| 단계 | 내용 |
|---|---|
| 트리거 | PR → preview 배포, `main` push → production 배포 |
| 비밀값 확인 | `VERCEL_TOKEN`·`VERCEL_ORG_ID`·`VERCEL_PROJECT_ID` 중 하나라도 없으면 안내만 남기고 건너뜀(CI 실패 아님) |
| env 확인 | `npx expo config`로 최종 Supabase URL·키를 계산해 비어 있으면 실패. `REQUIRE_SUPABASE_ENV=1`이면 `app.config.ts`도 같은 조건에서 실패 |
| 빌드 | `vercel build`가 `apps/mobile/vercel.json`의 명령(`pnpm --filter @clubuptree/mobile export:web`)으로 한 번 빌드 |
| 번들 검사 | `scripts/check-web-bundle.sh`: `service_role`, `sb_secret_<키>`, `PRIVATE`가 번들에 있으면 실패 |
| 배포 | `vercel deploy --prebuilt` (빌드 결과만 업로드). PR이면 미리보기 주소를 PR 코멘트로 남김 |
- Vercel 쪽 Git 자동 배포는 `vercel.json`의 `"git": { "deploymentEnabled": false }`로 끈다. Vercel 자체 빌드에는 GitHub Variables가 없어 Supabase URL이 빈 번들이 production을 덮어쓸 수 있기 때문. Vercel 프로젝트 Root Directory는 `apps/mobile`
- 일반 CI(`ci.yml`)도 웹 export와 번들 검사를 매 PR 실행해, Vercel 비밀값이 없어도 빌드 깨짐을 잡는다
- Hobby 미리보기 주소는 기본으로 Vercel 로그인 보호(Deployment Protection)가 켜져 있다. 휴대폰 테스트는 production 주소로 하거나 보호를 끈다

**헤더·라우팅** (정책: `apps/mobile/src/lib/pwa/hostingPolicy.ts`, 호스트별: `vercel.json` · `public/_headers` · `public/_redirects` · `firebase.json` — 상세 `docs/deploy/webapp-spa-hosting.md`)
| 경로 | 설정 | 이유 |
|---|---|---|
| 모든 경로 | 없는 파일은 `/index.html`로 rewrite (SPA 폴백) | `web.output: "single"`이라 `/club/123` 같은 주소를 새로고침해도 열려야 함. Vercel은 실제 파일을 먼저 찾으므로 `sw.js`·번들은 그대로 나감 |
| `/sw.js` | `Cache-Control: no-cache, max-age=0`, `Content-Type: application/javascript` | 서비스 워커 갱신을 바로 감지. 파일이 빠지면 폴백 HTML이 나가 등록이 실패하므로 배포 후 `curl -I /sw.js`로 확인 |
| `/`, `/index.html` | `Cache-Control: no-cache` | 새 배포의 번들 해시를 바로 가져오도록 |
| `/manifest.json` | `Cache-Control: no-cache`, `Content-Type: application/manifest+json` | 설치 가능 판정 |
| `/_expo/static/*`, `/assets/*` | `public, max-age=31536000, immutable` | 파일명이 해시 |
| 새 버전 UX | SW `waiting` → `AppUpdateBanner` 「새 버전이 있어요」+ 사용자 확인 후 새로고침. 경기·점수 입력 경로에서는 숨김 (강제 리로드 금지) | NFR-13, TC-WEB-04 |

**환경 변수** (`EXPO_PUBLIC_*`는 번들에 그대로 들어가므로 공개 값만)
| 변수 | 위치 | 비고 |
|---|---|---|
| `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY` | GitHub Actions Variables | 파일럿은 이 두 개만 필수. preview·production 모두 dev Supabase 사용 |
| `EXPO_PUBLIC_VAPID_PUBLIC_KEY`, `EXPO_PUBLIC_SENTRY_DSN` | GitHub Actions Variables | 선택. 없으면 웹 푸시·Sentry가 꺼짐 |
| `EXPO_PUBLIC_SITE_URL` | GitHub Actions Variables | 선택. 로그인 `redirectTo` 기준 주소. 비우면 `window.location.origin` (미리보기에 맞음) |
| `EXPO_PUBLIC_WEB_URL` | GitHub Actions Variables | 선택(OG 쓰려면 필요). 소개·공유 착지(`apps/web`) 공개 URL — 도메인 구매 전에는 Vercel 사이트 URL. 일정 카톡 공유 `/e/{id}` OG(FR-A12, T-026). **비우면** 웹앱 `getSiteUrl()`의 `/event/{id}`로 공유(미소유 도메인 하드코딩 금지) |
| `*_STG`, `*_PRD` 변형 | GitHub Actions Variables | stg·prd Supabase 프로젝트를 만든 뒤에만. 비어 있으면 기본 변수로 대체(`firstNonEmpty`) — GitHub는 없는 변수를 빈 문자열로 넘기므로 `??`를 쓰지 않는다 |
| `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` | GitHub Actions Secrets | 업로드 전용 |
| `SUPABASE_SERVICE_ROLE_KEY`, `VAPID_PRIVATE_KEY` | Supabase Edge Function secrets만 | 웹 빌드·Vercel 환경변수에 넣지 않는다 |
- PR 빌드는 `APP_ENV=staging`, `main`은 `production`. Supabase Auth URL 설정에 Site URL(production 주소)과 Redirect URLs(`https://<프로젝트>.vercel.app/**`, 미리보기 와일드카드, `http://localhost:8081/**`)을 등록한다

**CI 드리프트 검사.** `packages/core` 픽스처에서 생성하는 pgTAP 테스트(`scripts/gen-handicap-pgtap.mjs`, `gen-awards-pgtap.mjs`)를 CI에서 다시 생성하고 `git diff --exit-code supabase/tests`로 커밋된 파일과 다르면 실패한다.

**Metro와 `packages/core`.** core는 Deno·NodeNext 호환을 위해 `./x.js` 지정자로 `.ts`를 가져온다. `apps/mobile/metro.config.js`가 core 안의 상대 `.js` 지정자를 확장자 없이 다시 해석한다.

**카카오톡 인앱·iPhone 처리** (FR-A17, FLOW-16, SCR-508·509, `src/lib/platform/browserContext.ts`·`browserEnv.*.ts`)
| 상황 | 감지 | 표시 |
|---|---|---|
| 카카오톡 인앱 브라우저 | User-Agent에 `KAKAOTALK` | 화면 위 안내 띠 "외부 브라우저로 열기" + [닫기]. 회원이 버튼을 눌렀을 때만 `kakaotalk://web/openExternal?url=…`로 한 번 이동하고, 자동 이동·반복 호출은 하지 않는다(카카오 운영정책). 알림 설정 화면도 토글 대신 같은 버튼 |
| iPhone, 홈 화면 미추가 | iPhone/iPad UA(터치되는 Mac UA 포함) + `display-mode: standalone`도 `navigator.standalone`도 아님 | 알림 설정 화면에서 웹 푸시 토글 대신 3단계 안내(공유 → 홈 화면에 추가 → 아이콘으로 열고 알림 켜기) |
| 그 외 (Android Chrome, 홈 화면 아이콘으로 연 iPhone) | — | 웹 푸시 토글 |
- 서비스 워커·푸시 초기화는 `'serviceWorker' in navigator`·`'PushManager' in window`로 감싼다(iOS 카카오톡은 WKWebView라 `serviceWorker`가 없음)
- 노출 빈도 규칙(첫 참석 응답 직후 1회, 7일 간격, 닫으면 30일 숨김)과 Android 설치 버튼은 T-097 `InstallPrompt` 어댑터·`@clubuptree/core` `installPromptPolicy`로 처리한다. 새 버전 배너(`AppUpdateBanner`)와 동시에 띄우지 않는다

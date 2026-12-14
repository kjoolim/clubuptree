# 웹앱(PWA) SPA 호스팅 설정 (T-093)

근거: `docs/03_ARCHITECTURE.md` §15.4·§15.6, ADR-08, 호스팅 제안서의 공통 전제.  
결정 대기(수익 여부·도메인·stg/prd 리전) 값은 이 문서·설정 파일에 **넣지 않는다**. 자리만 이름으로 적는다.

## 산출물

| 파일 | 용도 |
|---|---|
| `apps/mobile/src/lib/pwa/hostingPolicy.ts` | 호스트 중립 캐시·SPA 정책 (단위 테스트 기준) |
| `apps/mobile/vercel.json` | Vercel rewrite·헤더 (ADR-08 현재 배포) |
| `apps/mobile/public/_headers` | Cloudflare Pages / Netlify 헤더 (`dist/`로 복사) |
| `apps/mobile/public/_redirects` | Netlify SPA 200 폴백 |
| `apps/mobile/firebase.json` | Firebase Hosting 대안 설정 (`public: dist`) |

빌드: 모노레포 루트에서 `pnpm --filter @clubuptree/mobile export:web` → `apps/mobile/dist/`.  
`scripts/stamp-sw-build.mjs`가 `dist/sw.js`의 `__SW_BUILD_ID__`를 배포 식별자로 바꿔 SW 갱신을 감지하게 한다.

## 캐시·라우팅 (모든 호스트 공통)

| 경로 | Cache-Control 등 | 이유 |
|---|---|---|
| `/sw.js` | `no-cache, max-age=0` + JS MIME | SW 즉시 재검증 |
| `/`, `/index.html` | `no-cache` | 새 번들 해시 즉시 반영 |
| `/manifest.json` | `no-cache` + manifest MIME | 설치 판정 |
| `/_expo/static/*`, `/assets/*` | `immutable` 1년 | 파일명 해시 |
| 그 외 미존재 경로 | `/index.html` rewrite(200) | Expo Router SPA |

실제 파일(`sw.js` 등)은 rewrite보다 우선한다. 배포 후 `curl -I https://<호스트>/sw.js`로 `Content-Type`이 JS인지 확인.

## 새 버전 안내

앱은 SW `waiting`을 감지하면 `AppUpdateBanner`로 「새 버전이 있어요」 + [새로고침]을 띄운다.  
사용자가 누르기 전에는 리로드하지 않고, 경기·점수·편성 입력 경로에서는 숨긴다 (TC-WEB-04).

## 사용자·운영 자리 (이름만)

호스트·도메인·리전을 정한 뒤에만 채운다. 값은 채팅·커밋·PR에 적지 않는다.

### GitHub Actions Secrets
- `VERCEL_TOKEN`
- `VERCEL_ORG_ID`
- `VERCEL_PROJECT_ID`
- (대안 호스트 시) `CLOUDFLARE_API_TOKEN` / Firebase 서비스 계정 시크릿 이름만 등록

### GitHub Actions Variables (`EXPO_PUBLIC_*` 공개 값만)
- `EXPO_PUBLIC_SUPABASE_URL` / `_STG` / `_PRD`
- `EXPO_PUBLIC_SUPABASE_ANON_KEY` / `_STG` / `_PRD`
- `EXPO_PUBLIC_VAPID_PUBLIC_KEY`
- `EXPO_PUBLIC_SENTRY_DSN` / `_STG` / `_PRD`
- `EXPO_PUBLIC_SITE_URL` (프로덕션 기준 URL; 비우면 `window.location.origin`)
- `EXPO_PUBLIC_WEB_URL` (소개 사이트; 도메인 확정 전 비워 둠)

### Supabase Dashboard → Authentication → URL Configuration
- Site URL: 프로덕션 웹앱 URL
- Redirect URLs: 프로덕션·로컬·(stg만) 프리뷰 와일드카드

### 결정 대기 (호스팅 제안서 §7)
1. 수익(회비·광고·유료) 여부 → Vercel Hobby/Pro
2. `app.<도메인>` DNS
3. stg/prd Supabase를 `ap-northeast-2`에 둘지

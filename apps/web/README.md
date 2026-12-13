# @clubuptree/web

소개·정책·초대/공유 착지·계정 삭제 사이트 (T-080·T-081·T-083 / FR-W01·W02·W03·W05·W07·W08·W09).

| 경로 | 내용 |
|---|---|
| `/`, `/en` | 랜딩 (목업 `Landing`) |
| `/terms`, `/privacy`, `/support` (+ `/en/…`) | 약관·개인정보·지원 |
| `/account/delete` (+ `/en/…`) | 계정 삭제 요청 (WEB-08, T-090 RPC) |
| `/auth/kakao` | 카카오 OIDC 콜백 (계정 삭제 로그인) |
| `/i/[code]`, `/en/i/[code]` | 초대 착지 (WEB-02, `preview_invite`) |
| `/e/[id]`, `/m/[id]`, `/b/[clubId]` | 일정·경기·회칙 공유 착지 (WEB-03) |
| `/og/invite|event|match|bylaw/...` | OG 이미지 (FR-W05) |

## 로컬

```bash
pnpm --filter @clubuptree/web tokens:css   # docs/design/tokens.ts → src/styles/tokens.css
pnpm --filter @clubuptree/web dev
pnpm --filter @clubuptree/web test
pnpm --filter @clubuptree/web e2e
pnpm --filter @clubuptree/web e2e:capture  # artifacts/screens/compare/WEB-01.png
```

환경 변수: `.env.example`의 `NEXT_PUBLIC_SITE_URL`(도메인 구매 전 Vercel URL; 비면 빌드 경고+`VERCEL_URL`),
`NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_SUPPORT_EMAIL`,
`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`(초대·공유 미리보기·계정 삭제 로그인),
`NEXT_PUBLIC_AUTH_PROVIDERS`(선택, 계정 삭제 로그인 버튼).
미소유 `clubuptree.app` 기본값은 쓰지 않는다 (T-026 / 03 §15.1).
카카오 Redirect URI·`KAKAO_REDIRECT_URIS`에 `{SITE}/auth/kakao`를 등록해야 웹 카카오 로그인이 된다.

## 배포

별도 Vercel 프로젝트(`clubuptree-web`). GHA가 `working-directory: apps/web`에서
`vercel pull/build/deploy`를 돌리므로 **Root Directory는 비워 둔다**(여기에 `apps/web`를
넣으면 `apps/web/apps/web`로 중복됨 — 웹앱 `apps/mobile`과 동일).  
워크플로: `.github/workflows/deploy-web-site.yml` (`VERCEL_WEB_PROJECT_ID`).

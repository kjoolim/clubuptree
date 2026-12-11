# @clubuptree/web

소개·정책 사이트 (T-080 / FR-W01·W07·W09, WEB-01·07·09).

| 경로 | 내용 |
|---|---|
| `/`, `/en` | 랜딩 (목업 `Landing`) |
| `/terms`, `/privacy`, `/support` (+ `/en/…`) | 약관·개인정보·지원 |
| `/i/[code]` 등 | T-081에서 추가 |

## 로컬

```bash
pnpm --filter @clubuptree/web tokens:css   # docs/design/tokens.ts → src/styles/tokens.css
pnpm --filter @clubuptree/web dev
pnpm --filter @clubuptree/web test
pnpm --filter @clubuptree/web e2e
pnpm --filter @clubuptree/web e2e:capture  # artifacts/screens/compare/WEB-01.png
```

환경 변수: `.env.example`의 `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_SUPPORT_EMAIL`.

## 배포

별도 Vercel 프로젝트(`clubuptree-web`). GHA가 `working-directory: apps/web`에서
`vercel pull/build/deploy`를 돌리므로 **Root Directory는 비워 둔다**(여기에 `apps/web`를
넣으면 `apps/web/apps/web`로 중복됨 — 웹앱 `apps/mobile`과 동일).  
워크플로: `.github/workflows/deploy-web-site.yml` (`VERCEL_WEB_PROJECT_ID`).

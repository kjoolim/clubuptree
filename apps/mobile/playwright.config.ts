import { defineConfig } from '@playwright/test';

// 웹앱 E2E·화면 대조 (AGENTS.md 4장). 로컬 Supabase + supabase/seed/demo.sql 이 필요하다.
// 빌드: scripts/screens.sh 가 dist-screens/ 를 만든 뒤 실행한다.
const port = Number(process.env.SCREENS_PORT ?? 4173);

export default defineConfig({
  testDir: './e2e-web',
  timeout: 120_000,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${port}`,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    locale: 'ko-KR',
    timezoneId: 'Asia/Seoul',
    colorScheme: 'light',
  },
  webServer: {
    command: `node e2e-web/serveSpa.mjs dist-screens ${port}`,
    port,
    reuseExistingServer: true,
  },
});

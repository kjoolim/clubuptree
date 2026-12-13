import { expect, test } from '@playwright/test';

import { captureWithMockup } from './compose';
import { anonKey, demoEmail, navigateInApp, pickClub, signIn } from './demo';

// T-133: SCR-610·612 게임판 — CI screens에서 비교 캡처
// 배드민턴 클럽을 만들고 일정을 연 뒤 게임판을 연다.

function ymd(d: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

test.beforeAll(() => {
  if (!anonKey) throw new Error('SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)');
});

test('SCR-612·610 게임판 열기·보드', async ({ page }) => {
  const stamp = Date.now() % 100000;
  const clubName = `보드클럽 ${stamp}`;
  const eventTitle = `목요 정기 운동 ${stamp}`;

  await signIn(page, demoEmail(5));
  await page.goto('/club/new');
  await page.getByLabel('클럽 이름').fill(clubName);
  await page.getByRole('tab', { name: '배드민턴' }).click();
  await page.getByRole('button', { name: '다음' }).click();
  await page.getByRole('button', { name: '다음' }).click();
  await page.getByRole('button', { name: '운영 설정 건너뛰기' }).click();
  await page.waitForURL('**/home**');
  // ActiveClubBootstrap 레이스 방지 — 방금 만든 배드민턴 클럽을 확실히 고른다
  await pickClub(page, clubName);

  await navigateInApp(page, '/event/new');
  await page.getByLabel('제목').fill(eventTitle);
  const start = new Date();
  start.setDate(start.getDate() + 3);
  await page.getByLabel('시작 날짜').fill(ymd(start));
  await page.getByLabel('시작 시간').fill('19:00');
  await page.getByRole('button', { name: '저장', exact: true }).click();
  await page.waitForURL(/\/event\//, { timeout: 20000 });

  await expect(page.getByRole('button', { name: '게임판 열기' })).toBeVisible({ timeout: 15000 });
  await page.getByRole('button', { name: '게임판 열기' }).click();
  await page.waitForURL('**/session/new**');
  await expect(page.getByRole('heading', { name: '게임판 열기' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  await captureWithMockup(page, {
    name: 'SCR-612',
    title: 'SCR-612 게임판 열기 (T-133)',
    mockup: 'BadmintonBoard',
  });

  await page.getByRole('button', { name: '게임판 열기' }).click();
  await page.waitForURL(/\/session\/[0-9a-f-]+$/);
  await expect(page.getByText('코트')).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole('button', { name: '체크인' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  await captureWithMockup(page, {
    name: 'SCR-610',
    title: 'SCR-610 배드민턴 게임판 (T-133)',
    mockup: 'BadmintonBoard',
  });
});

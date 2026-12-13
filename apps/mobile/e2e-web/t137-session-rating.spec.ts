import { expect, test } from '@playwright/test';

import { captureWithMockup } from './compose';
import { anonKey, demoEmail, navigateInApp, pickClub, signIn } from './demo';

// T-137: 오늘 기록(SCR-610 닫힘) · 배드민턴 실력 랭킹(SCR-301) — 라이트 캡처

function ymd(d: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

test.beforeAll(() => {
  if (!anonKey) throw new Error('SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)');
});

test('SCR-610 닫힘 오늘 기록 · SCR-301 bm_doubles', async ({ page }) => {
  const stamp = Date.now() % 100000;
  const clubName = `기록클럽 ${stamp}`;
  const eventTitle = `목요 기록 ${stamp}`;

  await signIn(page, demoEmail(5));
  await page.goto('/club/new');
  await page.getByLabel('클럽 이름').fill(clubName);
  await page.getByRole('tab', { name: '배드민턴' }).click();
  await page.getByRole('button', { name: '다음' }).click();
  await page.getByRole('button', { name: '다음' }).click();
  await page.getByRole('button', { name: '운영 설정 건너뛰기' }).click();
  await page.waitForURL('**/home**');
  await pickClub(page, clubName);

  await navigateInApp(page, '/event/new');
  await page.getByLabel('제목').fill(eventTitle);
  const start = new Date();
  start.setDate(start.getDate() + 2);
  await page.getByLabel('시작 날짜').fill(ymd(start));
  await page.getByLabel('시작 시간').fill('19:00');
  await page.getByRole('button', { name: '저장', exact: true }).click();
  await expect(page.getByText('일정을 만들었어요')).toBeVisible({ timeout: 20000 });
  await page.getByRole('button', { name: '일정 보기' }).click();
  await page.waitForURL(/\/event\/[0-9a-f-]+$/, { timeout: 20000 });

  const eventId = page.url().match(/\/event\/([0-9a-f-]+)/)?.[1];
  expect(eventId).toBeTruthy();

  const openBtn = page.getByRole('button', { name: '게임판 열기' });
  const linked = await openBtn
    .waitFor({ state: 'visible', timeout: 20000 })
    .then(() => true)
    .catch(() => false);
  if (linked) {
    await openBtn.click();
    await page.waitForURL('**/session/new**');
  } else {
    await navigateInApp(page, `/session/new?eventId=${eventId}`);
  }

  await expect(page.getByRole('heading', { name: '게임판 열기' })).toBeVisible({ timeout: 15000 });
  await page.getByRole('button', { name: '게임판 열기' }).click();
  await page.waitForURL(/\/session\/[0-9a-f-]+$/);
  await expect(page.getByRole('button', { name: '체크인' })).toBeVisible({ timeout: 15000 });

  await page.getByRole('button', { name: '게임판 닫기' }).click();
  await expect(page.getByText('게임판이 닫혔어요')).toBeVisible({ timeout: 15000 });
  await expect(page.getByText('오늘 기록')).toBeVisible({ timeout: 15000 });
  await expect(page.getByText('끝난 게임이 없어요')).toBeVisible();
  await page.waitForLoadState('networkidle');
  await captureWithMockup(page, {
    name: 'SCR-610-recap-t137',
    title: 'SCR-610 오늘 기록 · 닫힘 (T-137)',
    mockup: 'BadmintonBoard',
  });

  await navigateInApp(page, '/rank');
  await expect(page.getByText('배드민턴 랭킹')).toBeVisible({ timeout: 15000 });
  await page.waitForLoadState('networkidle');
  await captureWithMockup(page, {
    name: 'SCR-301-bm-t137',
    title: 'SCR-301 배드민턴 실력 점수 (T-137)',
    mockup: 'Ranking',
  });
});

import { expect, test } from '@playwright/test';

import { captureWithMockup } from './compose';
import { anonKey, navigateInApp, pickClub, signIn } from './demo';

// T-019a: 명부 회원 행에서 계정 연결 링크 발급·공유 — FR-A22, SCR-431·432
// 데모 골프 클럽 명부(권명부·황명부). 공유는 클립보드 복사로 검사한다.

const GOLF_CLUB = '위시티 자이 굿샷';

test.beforeAll(() => {
  if (!anonKey) throw new Error('SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)');
});

test('클럽 탭 명부에서 계정 연결 링크를 만들고 복사한다', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await signIn(page);
  await pickClub(page, GOLF_CLUB);
  await page.getByRole('tab', { name: '클럽', exact: true }).click();
  await page.waitForURL('**/club');

  await page.getByRole('button', { name: '명부 회원 · 계정 연결' }).click();
  await page.waitForURL('**/club/roster');

  // 시드: 활성 14명(앱 가입 12 + 명부 미가입 2). list_roster_members만 쓰면 2명만 보임 → 합쳐 표시
  await expect(
    page.getByRole('heading', { name: /전체 14 · 앱 가입 12 · 미가입 2/ }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: /회원 14명/ })).toBeVisible();
  await expect(page.getByText('권명부')).toBeVisible();
  await expect(page.getByText('황명부')).toBeVisible();
  await expect(page.getByText('앱 미가입', { exact: true })).toHaveCount(2);
  await page.waitForLoadState('networkidle');
  await captureWithMockup(page, {
    name: 'SCR-431',
    title: 'SCR-431 명부 회원 · 계정 연결 (T-019a)',
    mockup: 'ClubMenu',
  });

  await page.getByRole('button', { name: '권명부 계정 연결 링크 보내기' }).click();
  await expect(page.getByText(/연결 링크를 (보냈어요|복사했어요)/)).toBeVisible();

  const clipboard = await page.evaluate(async () => navigator.clipboard.readText());
  expect(clipboard).toContain('/roster/claim/');
  const token = clipboard.match(/\/roster\/claim\/([^\s]+)/)?.[1];
  expect(token).toBeTruthy();

  await navigateInApp(page, `/roster/claim/${token}`);
  await expect(page.getByRole('heading', { name: '명부 계정 연결' })).toBeVisible();
  await expect(page.getByText('이 기록이 내 것이 맞나요?')).toBeVisible();
  await page.waitForLoadState('networkidle');
  await captureWithMockup(page, {
    name: 'SCR-432',
    title: 'SCR-432 명부 계정 연결 (T-019a)',
    mockup: 'ClubMenu',
  });
});

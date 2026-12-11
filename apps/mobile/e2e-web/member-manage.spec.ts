import { expect, test } from '@playwright/test';

import { captureWithMockup } from './compose';
import { anonKey, navigateInApp, pickClub, signIn } from './demo';

// T-014a / T-017a: 운영진 가입 승인·회원 상세(표시 이름·강퇴) — FR-A02·A03·A14·A15, SCR-407·427
// 시드 대기 회원(서준호·신동욱)을 바꾸므로 같은 워커에서 순서대로 돌린다.

const GOLF_CLUB = '위시티 자이 굿샷';

test.describe.configure({ mode: 'serial' });

test.beforeAll(() => {
  if (!anonKey) throw new Error('SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)');
});

test('클럽 탭에서 가입 대기 배지를 보고 승인·거절한다', async ({ page }) => {
  await signIn(page);
  await pickClub(page, GOLF_CLUB);
  await page.getByRole('tab', { name: '클럽', exact: true }).click();
  await page.waitForURL('**/club');

  const manage = page.getByRole('button', { name: /회원 관리 · 가입 승인/ });
  await expect(manage).toContainText('2');
  await manage.click();
  await page.waitForURL('**/club/members/manage');

  await expect(page.getByRole('heading', { name: '가입 신청 2' })).toBeVisible();
  await expect(page.getByText('서준호')).toBeVisible();
  await expect(page.getByText('신동욱')).toBeVisible();
  await page.waitForLoadState('networkidle');
  await captureWithMockup(page, {
    name: 'SCR-407',
    title: 'SCR-407 회원 관리 · 가입 승인 (T-014a)',
    mockup: 'JoinInbox',
  });

  await page.getByRole('button', { name: '신동욱 거절' }).click();
  await expect(page.getByText('가입 신청을 거절했어요')).toBeVisible();
  await expect(page.getByRole('heading', { name: '가입 신청 1' })).toBeVisible();

  await page.getByRole('button', { name: '서준호 승인' }).click();
  await expect(page.getByText('가입을 승인했어요')).toBeVisible();
  await expect(page.getByRole('heading', { name: '가입 신청 0' })).toBeVisible();
  await expect(page.getByRole('button', { name: '서준호 회원 상세' })).toBeVisible();
});

test('승인한 회원의 표시 이름을 바꾸고 내보낸다', async ({ page }) => {
  await signIn(page);
  await pickClub(page, GOLF_CLUB);
  await navigateInApp(page, '/club/members/manage');

  await page.getByRole('button', { name: '서준호 회원 상세' }).click();
  await page.waitForURL('**/club/members/**');

  await expect(page.getByRole('heading', { name: '회원 상세' })).toBeVisible();
  // getByLabel('표시 이름')은 '표시 이름 저장' 버튼과도 겹친다
  await page.getByRole('textbox', { name: '표시 이름' }).fill('서준호(E2E)');
  await page.getByRole('button', { name: '표시 이름 저장' }).click();
  await expect(page.getByText('표시 이름을 저장했어요')).toBeVisible();
  await page.waitForLoadState('networkidle');
  await captureWithMockup(page, {
    name: 'SCR-427',
    title: 'SCR-427 회원 상세 (T-017a)',
    mockup: 'ClubMenu',
  });

  await page.getByRole('textbox', { name: '내보내는 이유' }).fill('E2E 정리');
  await page.getByRole('checkbox', { name: '다시 가입하지 못하게 해요' }).click();
  await page.getByRole('button', { name: /내보내기$/ }).click();
  await expect(page.getByText('클럽에서 내보냈어요')).toBeVisible();
});

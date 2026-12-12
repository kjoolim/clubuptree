import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test } from '@playwright/test';

import { captureWithMockup, compareDir, repoRoot } from './compose';
import { anonKey } from './demo';

// T-013: SCR-011 만료·재가입 불가 안내 + FLOW-01 미리보기 실패 경로
// 목업 png 없음 — 구현만 캡처하고 합성본에 "목업 없음" 표시.

test.describe('T-013 초대 불가 안내 (SCR-011)', () => {
  test('만료·폐기 코드는 가입 불가 화면으로 간다', async ({ page }) => {
    test.skip(!anonKey, 'SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)');
    mkdirSync(join(repoRoot, 'artifacts/screens'), { recursive: true });
    mkdirSync(compareDir, { recursive: true });

    await page.goto('/invite/ZZZZZZ');
    await expect(page.getByRole('heading', { name: '이 초대 링크는 쓸 수 없어요' })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText(/만료되었거나 폐기된 링크/)).toBeVisible();
    await page.waitForLoadState('networkidle');
    await captureWithMockup(page, {
      name: 'SCR-011',
      title: 'SCR-011 가입 불가 · 만료/폐기 (T-013)',
      mockup: 'Invite',
    });
  });

  test('재가입 불가·만료 사유 화면 문구와 캡처', async ({ page }) => {
    mkdirSync(join(repoRoot, 'artifacts/screens'), { recursive: true });
    mkdirSync(compareDir, { recursive: true });

    await page.goto('/invite/AB12CD/blocked?reason=invalid');
    await expect(page.getByRole('heading', { name: '이 초대 링크는 쓸 수 없어요' })).toBeVisible();
    await expect(page.getByText(/만료되었거나 폐기된 링크/)).toBeVisible();
    await page.waitForLoadState('networkidle');
    await captureWithMockup(page, {
      name: 'SCR-011',
      title: 'SCR-011 가입 불가 · 만료/폐기 (T-013)',
      mockup: 'Invite',
    });

    await page.goto('/invite/AB12CD/blocked?reason=blocked');
    await expect(page.getByRole('heading', { name: '지금은 다시 가입할 수 없어요' })).toBeVisible();
    await expect(page.getByText(/다시 들어오지 못하게/)).toBeVisible();
    await page.waitForLoadState('networkidle');
    await captureWithMockup(page, {
      name: 'SCR-011-rejoin',
      title: 'SCR-011 가입 불가 · 재가입 (T-013)',
      mockup: 'Invite',
    });
  });
});

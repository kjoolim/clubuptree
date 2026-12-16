import { expect, test } from '@playwright/test';

import { navigateInApp, pickClub, signIn } from './demo';
import { clickRsvpAnswer, expectRsvpCardAndBarXp } from './rsvpDetail';

const EVENT = 'e0000000-0000-4000-8000-000000000011';

const KAKAO_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 25.6.0';

test.describe('FLOW-16 홈 화면 추가·인앱 안내 (T-097, SCR-508·509)', () => {
  test('카톡 인앱 UA면 외부 브라우저 안내가 보이고 설치 시트는 없다', async ({ browser }) => {
    const context = await browser.newContext({
      userAgent: KAKAO_UA,
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    await signIn(page, 'minsu');
    await pickClub(page, 'jokgu');
    await navigateInApp(page, '/home');

    await expect(page.getByRole('button', { name: '외부 브라우저로 열기' })).toBeVisible();
    await expect(page.getByRole('button', { name: '주소 복사' })).toBeVisible();
    await expect(page.getByRole('button', { name: '다음에' })).toHaveCount(0);

    await context.close();
  });

  test('일반 브라우저에서 참석 응답 후 홈 화면 안내 시트가 뜬다', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page, 'minsu');
    await pickClub(page, 'jokgu');

    // 이전 안내 상태 초기화 — 첫 참석 응답으로 다시 띄운다
    await page.evaluate(async () => {
      const databases = await indexedDB.databases?.();
      // idb-keyval store "clubuptree" / "kv"
      await new Promise<void>((resolve, reject) => {
        const req = indexedDB.open('clubuptree');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('kv')) {
            db.close();
            resolve();
            return;
          }
          const tx = db.transaction('kv', 'readwrite');
          tx.objectStore('kv').delete('clubuptree:installPrompt');
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      });
      void databases;
    });

    await navigateInApp(page, `/event/${EVENT}`);
    await expect(page.getByRole('heading', { name: /목요 정기전|일정/ })).toBeVisible({
      timeout: 30_000,
    });

    // CLU-163: 응답 버튼은 바 region 안만 (명부 세그먼트와 분리). 카드·바 각각 검증
    await clickRsvpAnswer(page, '참석', undefined, { keepInstallPrompt: true });
    await expectRsvpCardAndBarXp(page, '참석');

    // SCR-508: iOS 에뮬이 아니면 notify/android, 에뮬 환경에 따라 제목·다음에
    const later = page.getByRole('button', { name: '다음에' });
    await expect(later).toBeVisible({ timeout: 15_000 });
    await later.click();
    await expect(later).toHaveCount(0);
  });
});

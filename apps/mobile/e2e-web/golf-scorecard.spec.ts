import { expect, test, type Page } from "@playwright/test";

import { captureWithMockup } from "./compose";
import { anonKey, navigateInApp, pickClub, signIn } from "./demo";

// T-048a / FLOW-05: 홀별 입력 → 상세 스코어카드 표 → 수정

async function openInput(page: Page) {
  await navigateInApp(page, "/record");
  await navigateInApp(page, "/match/new/golf");
  await expect(page.getByRole("tab", { name: "스크린", selected: true })).toBeVisible({
    timeout: 15_000,
  });
}

test.describe("골프 스코어카드 (SCR-203·204)", () => {
  test.beforeAll(() => {
    if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
  });

  test("홀별 입력 → 상세 표 → 스코어카드 수정", async ({ page }) => {
    await signIn(page);
    await pickClub(page, "위시티 자이 굿샷");

    await openInput(page);
    await page.getByLabel("코스", { exact: true }).fill("스코어카드 테스트 CC");
    await page.getByRole("button", { name: "홀별" }).click();
    await expect(page.getByText("전반 (OUT)")).toBeVisible();

    // 1홀 + 한 번 (기본 4 → 5) — 합계가 큰 숫자에 반영
    await page.getByRole("button", { name: "1홀: plus 1" }).first().click();
    await expect(page.getByText(/7[2-9]|8[0-9]/)).toBeVisible();

    await page.waitForTimeout(400);
    await captureWithMockup(page, {
      name: "SCR-203-scorecard-holes",
      title: "SCR-203 홀별 스코어카드 입력",
      mockup: "GolfInput",
    });

    await page.getByRole("button", { name: "저장하기" }).click();
    await expect(page.getByText("저장했어요")).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: "경기 보기" }).click();

    await expect(page.getByText("전반 (OUT)")).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(400);
    await captureWithMockup(page, {
      name: "SCR-204-scorecard-table",
      title: "SCR-204 스코어카드 표",
      mockup: "Record",
    });

    const edit = page.getByRole("button", { name: "스코어카드 수정" });
    if (await edit.isVisible()) {
      await edit.click();
      await page.getByRole("button", { name: "스코어카드 저장" }).click();
      await expect(page.getByText("전반 (OUT)")).toBeVisible();
    }
  });
});

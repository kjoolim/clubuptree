import { expect, test, type Page } from "@playwright/test";

import { captureWithMockup } from "./compose";
import { anonKey, navigateInApp, pickClub, signIn } from "./demo";

// SCR-203 골프 라운드 입력 (FR-B10, FLOW-05, 목업 GolfInput):
// 혼자 한 라운드를 저장하면 그 코스가 최근 코스 칩이 되고, 동반자 둘과 88타를 넣어 확인 요청까지 보낸다.

async function openInput(page: Page) {
  await navigateInApp(page, "/record");
  await navigateInApp(page, "/match/new/golf");
  await expect(page.getByRole("tab", { name: "스크린", selected: true })).toBeVisible({
    timeout: 15_000,
  });
}

async function typeScore(page: Page, digits: string) {
  for (const d of digits) await page.getByRole("button", { name: d, exact: true }).click();
}

test.describe("골프 라운드 입력 (SCR-203)", () => {
  test.beforeAll(() => {
    if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
  });

  test("혼자 저장 → 최근 코스 칩 → 동반자 둘과 88타, 멀리건 체크 후 확인 요청", async ({
    page,
  }) => {
    await signIn(page);
    await pickClub(page, "위시티 자이 굿샷");

    await openInput(page);
    await page.getByLabel("코스", { exact: true }).fill("카카오VX 일산");
    await typeScore(page, "90");
    await page.getByRole("button", { name: "저장하기" }).click();
    await expect(page.getByText("동반자 없이 저장했어요")).toBeVisible();

    await openInput(page);
    await page.getByRole("button", { name: "카카오VX 일산" }).click();
    await expect(page.getByLabel("코스", { exact: true })).toHaveValue("카카오VX 일산");
    await page.getByLabel("코스", { exact: true }).fill("골프존 식사점 · A코스");

    await page.getByRole("button", { name: "동반자 추가" }).click();
    await page.getByRole("button", { name: "박총무" }).click();
    await page.getByRole("button", { name: "이경기" }).click();
    await page.getByRole("button", { name: "닫기" }).last().click();
    await typeScore(page, "88");
    await expect(page.getByLabel("내 타수, 88, +16")).toBeVisible();

    await page.getByRole("button", { name: "박총무 타수 입력" }).click();
    await typeScore(page, "92");
    await page.getByRole("button", { name: "이경기 타수 입력" }).click();
    await typeScore(page, "101");
    await page.getByRole("button", { name: "이경기 타수 입력" }).click();
    await page.getByRole("checkbox", { name: "멀리건 1회 사용" }).click();
    await expect(page.getByRole("checkbox", { name: "멀리건 1회 사용" })).toBeChecked();

    await page.waitForTimeout(600);
    await captureWithMockup(page, {
      name: "SCR-203-filled",
      title: "SCR-203 골프 라운드 입력 · 동반자 둘과 88타",
      mockup: "GolfInput",
    });

    await page.getByRole("button", { name: "저장하고 동반자에게 확인 요청" }).click();
    await expect(page.getByText("동반자에게 확인 요청을 보냈어요")).toBeVisible();
  });
});

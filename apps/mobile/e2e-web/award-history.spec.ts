import { expect, test } from "@playwright/test";

import { captureWithMockup } from "./compose";
import { navigateInApp, pickClub, signIn } from "./demo";

// T-048 / SCR-437 수상 이력 — 시상 취소 UI (목업 없음 → Ranking 목록 모양과 나란히)

test.beforeEach(async ({ page }) => {
  await signIn(page);
  await pickClub(page, "위시티 자이 굿샷");
});

test("SCR-437 수상 이력에서 시상 취소를 연다", async ({ page }) => {
  await navigateInApp(page, "/awards/history");
  await expect(page.getByRole("heading", { name: "수상 이력" })).toBeVisible();
  await expect(page.getByText(/메달리스트/)).toBeVisible();

  await captureWithMockup(page, {
    name: "SCR-437",
    title: "수상 이력 (시상 취소)",
    mockup: "Ranking",
  });

  await page.getByRole("button", { name: "롱기스트 · 강지훈 시상 취소" }).click();
  await expect(page.getByRole("heading", { name: "시상을 취소할까요?" })).toBeVisible();
  const reason = page.getByLabel("취소 사유");
  await expect(reason).toBeVisible();
  await reason.fill("잘못 확정했어요");
  await expect(page.getByRole("button", { name: "시상 취소", exact: true })).toBeEnabled();
  await page.waitForTimeout(400);

  await captureWithMockup(page, {
    name: "SCR-437-revoke",
    title: "수상 이력 · 시상 취소 시트",
    mockup: "Ranking",
  });
});

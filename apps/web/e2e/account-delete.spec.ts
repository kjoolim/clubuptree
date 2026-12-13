import { expect, test } from "@playwright/test";

/** WEB-08 계정 삭제 — 로그인 게이트 (FR-W08) */
test("WEB-08 /account/delete 로그인 안내", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/account/delete");
  await expect(page.getByRole("heading", { level: 1, name: "계정 삭제" })).toBeVisible();
  await expect(page.getByText("삭제를 요청하려면 먼저 로그인해요.")).toBeVisible();
  await expect(page.getByRole("button", { name: "카카오로 로그인" })).toBeVisible();
});

test("WEB-08 /en/account/delete English", async ({ page }) => {
  await page.goto("/en/account/delete");
  await expect(page.getByRole("heading", { level: 1, name: "Delete account" })).toBeVisible();
  await expect(page.getByText("Sign in first to request deletion.")).toBeVisible();
});

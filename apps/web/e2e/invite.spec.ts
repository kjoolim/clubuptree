import { expect, test } from "@playwright/test";

test.describe("WEB-02·03 착지 (T-081)", () => {
  test("잘못된 초대 코드는 안내 화면", async ({ page }) => {
    await page.goto("/i/ZZZZZZ");
    // Supabase 미설정이면 unavailable, 설정 시 invalid
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toContainText(/쓸 수 없어요|불러오지 못했어요/);
  });

  test("없는 일정·경기·회칙 공유는 안내 화면", async ({ page }) => {
    const missing = "00000000-0000-4000-8000-000000000099";
    await page.goto(`/e/${missing}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.goto(`/m/${missing}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.goto(`/b/${missing}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });

  test("영어 초대 착지 경로가 있다", async ({ page }) => {
    await page.goto("/en/i/ZZZZZZ");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });
});

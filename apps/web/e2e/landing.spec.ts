import { expect, test } from "@playwright/test";

test.describe("WEB-01 랜딩", () => {
  test("히어로·CTA·정책 링크가 보인다", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("동호회");
    await expect(page.getByText("골프 · 족구 · 배드민턴 동호회 운영 앱")).toBeVisible();
    await expect(page.getByRole("heading", { name: "배드민턴" })).toBeVisible();
    await expect(page.getByRole("link", { name: "우리 클럽 시작하기" }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: "초대 링크를 받았어요" }).first()).toBeVisible();
    await expect(page.getByRole("navigation", { name: "주 메뉴" })).toBeVisible();
    await expect(page.getByRole("contentinfo").getByRole("link", { name: "이용약관" })).toHaveAttribute(
      "href",
      "/terms",
    );
    await expect(
      page.getByRole("contentinfo").getByRole("link", { name: "개인정보처리방침" }),
    ).toHaveAttribute("href", "/privacy");
  });

  test("약관·개인정보·지원 페이지가 열린다", async ({ page }) => {
    await page.goto("/terms");
    await expect(page.getByRole("heading", { level: 1, name: "이용약관" })).toBeVisible();
    await page.goto("/privacy");
    await expect(page.getByRole("heading", { level: 1, name: "개인정보처리방침" })).toBeVisible();
    await page.goto("/support");
    await expect(page.getByRole("heading", { level: 1, name: "고객지원" })).toBeVisible();
  });

  test("영어 랜딩이 있다", async ({ page }) => {
    await page.goto("/en");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("grow");
    await expect(page.getByRole("link", { name: "Start our club" }).first()).toBeVisible();
  });

  test("초대 코드 링크가 사이트 착지 /i/ 경로를 가리킨다", async ({ page }) => {
    await page.goto("/");
    await page.getByLabel("초대 코드").fill("AB3K7M");
    await expect(page.getByRole("link", { name: "앱에서 계속" })).toHaveAttribute(
      "href",
      /\/i\/AB3K7M$/,
    );
  });
});

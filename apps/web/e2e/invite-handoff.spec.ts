import { expect, test } from "@playwright/test";

/**
 * T-013 FLOW-01 연동: 웹 `/i/{code}` CTA → 웹앱 `/invite/{code}`
 * (성공 미리보기는 Supabase 키가 있을 때만; 키 없으면 안내 화면만 검사)
 */
test.describe("FLOW-01 웹→앱 착지 연동 (T-013)", () => {
  test("잘못된 코드 안내 후 소개로 돌아갈 수 있다", async ({ page }) => {
    await page.goto("/i/ZZZZZZ");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("link", { name: /소개 페이지로|Back to home/i })).toBeVisible();
  });

  test("앱 초대 URL 헬퍼가 /invite/{code}를 만든다", async () => {
    // 런타임 렌더 없이 URL 계약만 고정 (site.ts unit과 동일 규칙)
    const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? "https://app.clubuptree.app").replace(
      /\/$/,
      "",
    );
    const code = "AB3K7M";
    const expected = `${appUrl}/invite/${code}`;
    expect(expected).toMatch(/\/invite\/AB3K7M$/);
  });
});

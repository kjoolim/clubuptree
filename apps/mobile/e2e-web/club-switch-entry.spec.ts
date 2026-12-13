import { expect, test } from "@playwright/test";

import { captureWithMockup } from "./compose";
import { anonKey, signIn } from "./demo";

// SCR-005a: 클럽 2개 이상이면 앱 시작 시 클럽 선택 → 고르면 홈

const JOKGU_CLUB = "위시티 족구";

test.beforeAll(() => {
  if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
});

test("클럽 2개면 시작 시 선택 화면이 나오고 고르면 홈으로 간다", async ({ page }) => {
  await signIn(page);
  await page.goto("/");
  await page.waitForURL("**/club/switch**");

  await expect(page.getByRole("heading", { name: "클럽 선택" })).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByRole("button", { name: "뒤로" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "새 클럽 만들기" })).toBeVisible();

  await page.waitForLoadState("networkidle");
  await captureWithMockup(page, {
    name: "SCR-005a",
    title: "SCR-005a 클럽 선택 (시작 분기)",
    mockup: "ClubSelect",
  });

  await page.getByRole("button", { name: new RegExp(JOKGU_CLUB) }).first().click();
  await page.waitForURL("**/home");
  await expect(page.getByRole("button", { name: "클럽 전환" })).toContainText(JOKGU_CLUB, {
    timeout: 15_000,
  });
});

test("같은 세션에서 / 로 다시 가도 선택 화면을 다시 묻지 않는다", async ({ page }) => {
  await signIn(page);
  await page.goto("/");
  await page.waitForURL("**/club/switch**");
  await page.getByRole("button", { name: new RegExp(JOKGU_CLUB) }).first().click();
  await page.waitForURL("**/home");

  // 전체 새로고침 없이 히스토리만 / 로 — entryChoiceDone이 남아서 홈으로
  await page.evaluate(() => {
    window.history.pushState({}, "", "/");
    window.dispatchEvent(new PopStateEvent("popstate", { state: {} }));
  });
  await page.waitForURL("**/home");
  await expect(page.getByRole("button", { name: "클럽 전환" })).toContainText(JOKGU_CLUB);
});

import { expect, test } from "@playwright/test";

import { captureWithMockup } from "./compose";
import { anonKey, pickClub, signIn } from "./demo";

// T-015a: 마지막 활성 클럽을 저장하고 새로고침·앱 재시작 때 복원한다 (FR-A03, SCR-101 TopBar)

const GOLF_CLUB = "위시티 자이 굿샷";
const JOKGU_CLUB = "위시티 족구";

test.beforeAll(() => {
  if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
});

test("클럽을 고른 뒤 새로고침해도 상단 바에 같은 클럽이 남는다", async ({ page }) => {
  await signIn(page);
  await pickClub(page, GOLF_CLUB);

  await expect(page.getByRole("button", { name: "클럽 전환" })).toContainText(GOLF_CLUB);

  await page.reload();
  await page.waitForURL("**/home");
  await expect(page.getByRole("button", { name: "클럽 전환" })).toContainText(GOLF_CLUB, {
    timeout: 15_000,
  });

  await page.waitForLoadState("networkidle");
  await captureWithMockup(page, {
    name: "SCR-101-active-club",
    title: "SCR-101 활성 클럽 복원 (T-015a)",
    mockup: "Main",
  });
});

test("다른 클럽으로 바꾼 뒤 새로고침하면 그 클럽이 복원된다", async ({ page }) => {
  await signIn(page);
  await pickClub(page, GOLF_CLUB);
  await pickClub(page, JOKGU_CLUB);

  await expect(page.getByRole("button", { name: "클럽 전환" })).toContainText(JOKGU_CLUB);

  await page.reload();
  await page.waitForURL("**/home");
  await expect(page.getByRole("button", { name: "클럽 전환" })).toContainText(JOKGU_CLUB, {
    timeout: 15_000,
  });
  await expect(page.getByRole("button", { name: "클럽 전환" })).not.toContainText(GOLF_CLUB);
});

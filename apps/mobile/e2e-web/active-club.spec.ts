import { expect, test } from "@playwright/test";

import { captureWithMockup } from "./compose";
import { anonKey, pickClub, signIn } from "./demo";

// T-015a + SCR-005a: 마지막 활성 클럽은 저장·표시하고, 앱을 새로 열면 2개 이상일 때 다시 고른다

const GOLF_CLUB = "위시티 자이 굿샷";
const JOKGU_CLUB = "위시티 족구";

test.beforeAll(() => {
  if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
});

test("클럽을 고른 뒤 세션 안에서는 상단 바에 같은 클럽이 남는다", async ({ page }) => {
  await signIn(page);
  await pickClub(page, GOLF_CLUB);

  await expect(page.getByRole("button", { name: "클럽 전환" })).toContainText(GOLF_CLUB);

  await page.waitForLoadState("networkidle");
  await captureWithMockup(page, {
    name: "SCR-101-active-club",
    title: "SCR-101 활성 클럽 복원 (T-015a)",
    mockup: "Main",
  });
});

test("새로고침하면 클럽 선택으로 오고, 마지막 클럽 표시 뒤 고르면 복원된다", async ({ page }) => {
  await signIn(page);
  await pickClub(page, GOLF_CLUB);
  await pickClub(page, JOKGU_CLUB);

  await expect(page.getByRole("button", { name: "클럽 전환" })).toContainText(JOKGU_CLUB);

  await page.reload();
  // 새로고침은 JS 세션이 새로 열려 ClubEntryGate가 선택 화면으로 보낸다 (SCR-005a)
  await page.waitForURL("**/club/switch**", { timeout: 30_000 });
  // 리프레시 T-212: 마지막 클럽 배지 문구는 "최근"
  await expect(page.getByText("최근")).toBeVisible({ timeout: 15_000 });

  await page.getByRole("button", { name: new RegExp(JOKGU_CLUB) }).first().click();
  await page.waitForURL("**/home");
  await expect(page.getByRole("button", { name: "클럽 전환" })).toContainText(JOKGU_CLUB, {
    timeout: 15_000,
  });
  await expect(page.getByRole("button", { name: "클럽 전환" })).not.toContainText(GOLF_CLUB);
});

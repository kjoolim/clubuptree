import { expect, test } from "@playwright/test";

import { anonKey, pickClub, signIn } from "./demo";

// T-007a: 공통 상단 바·하단 탭 바를 목업대로 (IMPLEMENTATION_GUIDE 1장 "하단 탭 바·상단 바", #73 리뷰)
// 데모: 족구 클럽에서 회원(6)이 넣은 경기를 데모 사용자(1)가 확인해야 한다 → 기록 탭 배지 1

test.beforeAll(() => {
  if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
});

test("탭 바는 선 아이콘, 기록 탭에 확인 요청 배지가 있고 확인하면 사라진다", async ({ page }) => {
  await signIn(page);
  await pickClub(page, "위시티 족구");

  for (const name of ["홈", "랭킹", "클럽"]) {
    const tab = page.getByRole("tab", { name, exact: true });
    await expect(tab).toBeVisible();
    await expect(tab.locator("svg").first()).toBeVisible();
  }
  const record = page.getByRole("tab", { name: "기록, 확인 요청 1건" });
  await expect(record).toBeVisible();
  await expect(record.getByText("1", { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/^[⌂✎♛☺◎▾]$/)).toHaveCount(0);

  await expect(page.getByRole("button", { name: "클럽 전환" }).locator("svg")).toHaveCount(1);
  await expect(page.getByRole("button", { name: /^알림/ }).locator("svg")).toHaveCount(1);

  await record.click();
  await page.waitForURL("**/record");
  await page.getByRole("button", { name: "결과 맞아요" }).first().click();
  await expect(page.getByRole("tab", { name: "기록", exact: true })).toBeVisible();
  await expect(page.getByRole("tab", { name: /확인 요청/ })).toHaveCount(0);
});

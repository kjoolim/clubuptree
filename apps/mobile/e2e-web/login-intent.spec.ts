import { expect, test } from "@playwright/test";

import { signIn } from "./demo";

// T-080a: 소개 사이트 '우리 클럽 시작하기' → /login?intent=create-club
// 로그인된 상태로 들어와도 훅 #300 없이 클럽 만들기로 이어진다

test("로그인 상태에서 /login?intent=create-club → 클럽 만들기 화면", async ({ page }) => {
  await signIn(page);
  await page.goto("/login?intent=create-club");
  await page.waitForURL("**/club/new**");
  await expect(page.getByRole("heading", { name: "클럽 만들기" })).toBeVisible();
  await expect(page.getByLabel("클럽 이름")).toBeVisible();
});

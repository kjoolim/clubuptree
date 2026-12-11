import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

import { expect, test, type Page } from "@playwright/test";

import { anonKey, pickClub, signInOnce, supabaseUrl } from "./demo";

// T-010b: 상단 바 아바타 → 내 정보(SCR-502) → 로그아웃 → 로그인 화면, 새로고침해도 로그아웃 유지 (FR-A00)
// 서버 세션을 모두 끊으므로(scope global) scripts/screens.sh 맨 마지막에 돌린다.

// T-010c에서 로그인 화면 문구가 바뀌어도 맞도록 카카오 버튼으로 로그인 화면을 알아본다
const loginScreen = (page: Page) => page.getByRole("button", { name: /^카카오로/ });

const outDir = join(resolve(__dirname, "../../.."), "artifacts/screens");

test.beforeAll(() => {
  if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
});

test("아바타로 내 정보에 들어가 로그아웃하면 새로고침해도 로그인 화면에 머문다", async ({ page }) => {
  const { storageKey, refreshToken } = await signInOnce(page);
  await pickClub(page, "위시티 자이 굿샷");

  await page.getByRole("button", { name: /^내 프로필/ }).click();
  await page.waitForURL("**/me");
  await expect(page.getByRole("heading", { name: "내 정보" })).toBeVisible();
  await expect(page.getByText("클럽 프로필").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "계정 삭제" })).toBeVisible();
  mkdirSync(outDir, { recursive: true });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(outDir, "SCR-502-dark.png") });
  await page.emulateMedia({ colorScheme: "light" });

  await page.getByRole("button", { name: "로그아웃" }).click();
  await expect(page.getByText("로그아웃할까요?")).toBeVisible();
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(outDir, "SCR-502-logout.png") });
  await page.getByRole("button", { name: "로그아웃" }).last().click();

  await page.waitForURL("**/login");
  await expect(loginScreen(page)).toBeVisible();
  expect(await page.evaluate((key) => localStorage.getItem(key), storageKey)).toBeNull();

  await page.reload();
  await expect(loginScreen(page)).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/login");

  await page.goto("/me");
  await page.waitForURL("**/login");
  await page.goto("/");
  await page.waitForURL("**/login");
  await expect(loginScreen(page)).toBeVisible();

  const res = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=refresh_token`, {
    method: "POST",
    headers: { apikey: anonKey, "Content-Type": "application/json" },
    body: JSON.stringify({ refresh_token: refreshToken }),
  });
  expect(res.ok).toBe(false);
});

import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

import { expect, test, type Page } from "@playwright/test";

// T-010c: 로그아웃 상태에서 / → 로그인 한 화면(목업 Login). 카카오 버튼은 가이드 색,
// 시스템이 다크 모드여도 로그인 전 화면은 라이트로 고정 (FR-A00, SCR-001·003)

const outDir = join(resolve(__dirname, "../../.."), "artifacts/screens");
/** 커밋용(gitignore가 screens/* 제외·compare/만 허용) */
const compareDir = join(outDir, "compare");

/** 글자에서 위로 올라가며 처음 만나는 불투명 배경색 = 화면 배경 */
async function screenBackground(page: Page, text: string) {
  return page.getByText(text).first().evaluate((el) => {
    let node: Element | null = el;
    while (node) {
      const bg = getComputedStyle(node).backgroundColor;
      if (bg && bg !== "rgba(0, 0, 0, 0)" && bg !== "transparent") return bg;
      node = node.parentElement;
    }
    return "";
  });
}

test("로그아웃 상태로 /에 들어오면 로그인 화면이고 새로고침해도 그대로다", async ({ page }) => {
  await page.goto("/");
  await page.waitForURL("**/login");

  await expect(page.getByRole("heading", { name: "ClubUpTree" })).toBeVisible();
  await expect(page.getByText(/단톡방 대신,/)).toBeVisible();
  const kakao = page.getByRole("button", { name: "카카오로 시작하기" });
  await expect(kakao).toBeVisible();
  await expect(kakao).toHaveCSS("background-color", "rgb(254, 229, 0)");
  await expect(kakao.locator("svg")).toHaveCount(1);
  // T-010d: Google은 EXPO_PUBLIC_AUTH_PROVIDERS에 넣어야 보인다(기본 kakao,email, TC-AUTH-10)
  await expect(page.getByRole("button", { name: "Google 계정으로 계속하기" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "인증번호 받기" })).toBeVisible();
  await expect(page.getByRole("link", { name: "초대 링크를 받았어요" })).toBeVisible();

  await page.reload();
  await expect(kakao).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/login");

  await page.goto("/onboarding");
  await page.waitForURL("**/login");
});

test("시스템이 다크 모드여도 라이트 배경으로 고정된다 (파일럿 06 §5)", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  await page.waitForURL("**/login");
  await expect(page.getByRole("button", { name: "카카오로 시작하기" })).toBeVisible();

  // T-210 리프레시 bg #f7f5f0
  expect(await screenBackground(page, "비밀번호 없이 바로 시작해요")).toBe("rgb(247, 245, 240)");
  // color-scheme 메타·CSS가 라이트인지
  const colorScheme = await page.locator('meta[name="color-scheme"]').getAttribute("content");
  expect(colorScheme).toBe("light");
  mkdirSync(compareDir, { recursive: true });
  await page.waitForTimeout(300);
  // 시스템이 dark여도 라이트 UI — PR 참조용 캡처(compare/에 커밋)
  await page.screenshot({
    path: join(compareDir, "pilot-light-lock-system-dark.png"),
  });
});

test("초대 링크를 붙여 넣으면 초대 화면으로 간다", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("link", { name: "초대 링크를 받았어요" }).click();
  await page.getByLabel("초대 링크 또는 초대코드").fill("https://app.clubuptree.app/invite/AB12CD");
  await page.getByRole("button", { name: "열기" }).click();
  await page.waitForURL("**/invite/AB12CD");
});

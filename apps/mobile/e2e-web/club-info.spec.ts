import { expect, test } from "@playwright/test";

import { captureWithMockup } from "./compose";
import { anonKey, demoEmail, navigateInApp, pickClub, signIn } from "./demo";

// T-007c (FR-A01, SCR-424a): 클럽 설정 '이름·엠블럼·소개'·'종목·지역' → 클럽 정보 수정.
// 운영진만 저장, 경기 기록·종목 전용 데이터가 있는 클럽은 종목을 바꿀 수 없다.

const GOLF_CLUB = "위시티 자이 굿샷";

test.beforeAll(() => {
  if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
});

test("SCR-424a 종목 데이터가 있는 클럽은 종목이 잠기고, 굴려도 헤더가 남는다", async ({
  page,
}) => {
  await signIn(page);
  await pickClub(page, GOLF_CLUB);
  await page.getByRole("tab", { name: "클럽", exact: true }).click();
  await page.getByRole("button", { name: "클럽 설정" }).click();
  await page.getByRole("button", { name: /^이름·엠블럼·소개, / }).click();
  await page.waitForURL("**/club/info");

  await expect(page.getByRole("textbox", { name: "클럽 이름" })).toHaveValue(GOLF_CLUB);
  await expect(page.getByLabel(`엠블럼 미리보기, ${GOLF_CLUB[0]}`)).toBeVisible();
  await expect(
    page.getByText("경기 기록이나 종목 전용 데이터가 있어서 종목은 바꿀 수 없어요"),
  ).toBeVisible();
  await expect(page.getByRole("tab", { name: "족구" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "저장" })).toBeDisabled();
  await page.waitForLoadState("networkidle");
  await captureWithMockup(page, {
    name: "SCR-424a",
    title: "SCR-424a 클럽 정보 수정",
    mockup: "ClubSettings",
  });

  await page.setViewportSize({ width: 390, height: 520 });
  const back = page.getByRole("button", { name: "뒤로" });
  await page.mouse.move(195, 300);
  await page.mouse.wheel(0, 4000);
  await expect(
    page.getByText("이름을 바꿔도 지난 기록과 공유 카드는 그대로예요."),
  ).toBeInViewport();
  await expect(back).toBeInViewport();
  await expect(page.getByRole("heading", { name: "클럽 정보", exact: true })).toBeInViewport();
  await back.click();
  await page.waitForURL("**/club/settings");
});

test("SCR-424a 회원은 클럽 정보를 볼 수만 있다", async ({ page }) => {
  await signIn(page, demoEmail(5));
  await pickClub(page, GOLF_CLUB);
  await navigateInApp(page, "/club/info");
  await expect(page.getByText("클럽 정보는 운영진만 바꿀 수 있어요")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "클럽 이름" })).not.toBeEditable();
  await expect(page.getByRole("button", { name: "저장" })).toBeDisabled();
});

test("SCR-424a 운영진은 이름·색·소개·지역을 고치고, 기록 없는 클럽은 종목도 바꾼다", async ({
  page,
}) => {
  const suffix = Date.now() % 100000;
  const name = `정보 수정 ${suffix}`;
  const renamed = `족구 모임 ${suffix}`;
  await signIn(page, demoEmail(5));
  await page.goto("/club/new");
  await page.getByRole("textbox", { name: "클럽 이름" }).fill(name);
  await page.getByRole("tab", { name: "골프" }).click();
  await page.getByRole("button", { name: "다음" }).click();
  await page.getByRole("button", { name: "다음" }).click();
  await page.getByRole("button", { name: "운영 설정 건너뛰기" }).click();
  await page.waitForURL("**/home**");

  await page.getByRole("tab", { name: "클럽", exact: true }).click();
  await page.getByRole("button", { name: "클럽 설정" }).click();
  await page.getByRole("button", { name: /^종목·지역, / }).click();
  await page.waitForURL("**/club/info");

  await page.getByRole("textbox", { name: "클럽 이름" }).fill(renamed);
  await page.getByRole("radio", { name: "보라" }).click();
  await expect(page.getByLabel(`엠블럼 미리보기, ${renamed[0]}`)).toBeVisible();
  await page.getByRole("textbox", { name: "소개" }).fill("화요일 저녁 족구");
  await expect(page.getByText("9/200자")).toBeVisible();
  await page.getByRole("tab", { name: "족구" }).click();
  await page.getByRole("textbox", { name: "지역" }).fill("오산시");
  await page.getByRole("button", { name: "저장" }).click();
  await expect(page.getByText("저장했어요")).toBeVisible();
  await expect(page.getByRole("button", { name: "저장" })).toBeDisabled();

  await page.getByRole("button", { name: "뒤로" }).click();
  await page.waitForURL("**/club/settings");
  const sportRow = page.getByRole("button", { name: "종목·지역, 족구 · 오산시" });
  await expect(sportRow).toBeVisible();
  // 다시 열면 서버에서 새로 읽은 값이 채워진다
  await sportRow.click();
  await page.waitForURL("**/club/info");
  await expect(page.getByRole("textbox", { name: "클럽 이름" })).toHaveValue(renamed);
  await expect(page.getByRole("textbox", { name: "소개" })).toHaveValue("화요일 저녁 족구");
  await expect(page.getByRole("textbox", { name: "지역" })).toHaveValue("오산시");
  await expect(page.getByRole("radio", { name: "보라" })).toBeChecked();
  await expect(page.getByRole("tab", { name: "족구" })).toHaveAttribute("aria-selected", "true");

  await page.getByRole("button", { name: "뒤로" }).click();
  await page.waitForURL("**/club/settings");
  await page.getByRole("button", { name: "뒤로" }).click();
  await page.waitForURL("**/club");
  await expect(page.getByRole("heading", { name: renamed })).toBeVisible();
});

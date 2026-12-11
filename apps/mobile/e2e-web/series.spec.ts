import { join } from "node:path";

import { expect, test } from "@playwright/test";

import { captureWithMockup, compareDir } from "./compose";
import { anonKey, navigateInApp, pickClub, signIn } from "./demo";

// T-020c 완료 기준 (FR-A31, SCR-403·439): 매월 반복 1년 → 미리보기가 맞고
// 저장하면 12개가 생기며, 반복 일정 목록에 규칙·다음 날짜·남은 횟수가 보인다.
// 다른 E2E의 "다음 일정"을 건드리지 않게 5주 뒤부터 만들고 screens.sh 끝쪽에서 돈다.

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
const NTH = ["첫째", "둘째", "셋째", "넷째"];

function ymd(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

test.describe("반복 일정 (T-020c)", () => {
  test.beforeAll(() => {
    if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
  });

  test("매월 셋째 일요일처럼 1년치를 만들고 반복 일정 목록에서 본다", async ({ page }) => {
    await signIn(page);
    await pickClub(page, "위시티 자이 굿샷");
    await navigateInApp(page, "/event/new");

    const start = new Date();
    start.setDate(start.getDate() + 35);
    while (start.getDate() > 28) start.setDate(start.getDate() + 1);
    const chip = `${NTH[Math.ceil(start.getDate() / 7) - 1]} ${WEEKDAYS[start.getDay()]}요일`;

    await page.getByLabel("제목").fill("E2E 반복 정모");
    await page.getByLabel("시작 날짜").fill(ymd(start));
    await page.getByLabel("시작 시간").fill("07:30");

    await page.getByRole("tab", { name: "매월" }).click();
    await page.getByRole("button", { name: chip }).click();
    await expect(page.getByRole("button", { name: chip })).toHaveAttribute("aria-pressed", "true");
    const year = page.getByRole("button", { name: "1년 · 12회" });
    await expect(year).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText("1년치 12개를 한 번에 만들어요.", { exact: false })).toBeVisible();

    const preview = page.getByLabel("다음 일정 미리보기");
    await expect(preview.getByText(/07:30$/)).toHaveCount(3);
    await expect(preview.getByText(/^외 9개 · \d{4}년 \d+월 \d+일까지$/)).toBeVisible();
    await expect(page.getByText("티오프·조편성은 회차마다 따로 정해요.")).toBeVisible();

    await page
      .getByRole("tab", { name: "매월" })
      .evaluate((el) => el.scrollIntoView({ block: "start" }));
    await page.waitForTimeout(400);
    await captureWithMockup(page, {
      name: "SCR-403-repeat",
      title: "SCR-403 일정 만들기 · 반복",
      mockup: "EventRepeat",
    });

    await page.getByRole("button", { name: "1년 일정 만들기 · 12개" }).click();
    await expect(page.getByText("반복 일정 12개를 만들었어요")).toBeVisible();

    await navigateInApp(page, "/club/settings");
    await page.getByRole("button", { name: /^반복 일정/ }).click();
    await page.waitForURL("**/club/series");
    const row = page.getByLabel(/^E2E 반복 정모, /).first();
    await expect(row).toContainText(`매월 ${chip} 07:30`);
    await expect(row).toContainText("남은 12회");
    await expect(row).toContainText(/다음 \d+월 \d+일 \(.\)/);
    await page.screenshot({ path: join(compareDir, "SCR-439.png") });
  });
});

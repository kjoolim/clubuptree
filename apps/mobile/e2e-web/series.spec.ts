import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { expect, test, type Page } from "@playwright/test";

import { anonKey, navigateInApp, pickClub, signIn } from "./demo";

// T-020c 완료 기준 (FR-E01·E03, SCR-403·439, FLOW-10): 매월 반복 1년 → 미리보기가 맞고
// 저장하면 12개가 생기며, 반복 일정 목록에 규칙·다음 날짜·남은 횟수가 보인다.
// 다른 E2E의 "다음 일정"을 건드리지 않게 5주 뒤부터 만들고 screens.sh 끝쪽에서 돈다.

const repoRoot = resolve(__dirname, "../../..");
const compareDir = join(repoRoot, "artifacts/screens/compare");
const mockup = join(repoRoot, "docs/design/mockups/png/EventRepeat.png");
const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
const NTH = ["첫째", "둘째", "셋째", "넷째"];

function ymd(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function dataUrl(file: string) {
  return `data:image/png;base64,${readFileSync(file).toString("base64")}`;
}

/** 목업 EventRepeat과 반복 영역 캡처를 좌우로 붙인다 (IMPLEMENTATION_GUIDE §7) */
async function compose(page: Page, capture: string) {
  const left = existsSync(mockup) ? `<img src="${dataUrl(mockup)}" />` : "목업 없음";
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    body{margin:0;background:#eaf2ec;font-family:sans-serif;color:#16211c}
    h1{font-size:18px;margin:12px 16px}
    .row{display:flex;gap:16px;padding:0 16px 16px}
    .col{width:390px}
    .col p{margin:0 0 6px;font-size:14px;color:#56645d}
    .frame{width:390px;height:844px;background:#fff;overflow:hidden;border:1px solid #d5ddd8}
    .frame img{width:390px;display:block}
  </style></head><body>
    <h1>SCR-403 일정 만들기 · 반복</h1>
    <div class="row">
      <div class="col"><p>목업 EventRepeat</p><div class="frame">${left}</div></div>
      <div class="col"><p>구현</p><div class="frame"><img src="${dataUrl(capture)}" /></div></div>
    </div></body></html>`;
  const sheet = await page.context().newPage();
  await sheet.setViewportSize({ width: 828, height: 920 });
  await sheet.setContent(html);
  await sheet.screenshot({ path: join(compareDir, "SCR-403-repeat.png"), fullPage: true });
  await sheet.close();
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
    mkdirSync(compareDir, { recursive: true });
    const capture = join(repoRoot, "artifacts/screens/SCR-403-repeat.png");
    await page.screenshot({ path: capture });
    await compose(page, capture);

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

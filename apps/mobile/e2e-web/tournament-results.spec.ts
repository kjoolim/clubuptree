import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { expect, test, type Page } from "@playwright/test";

import { anonKey, demoEmail, navigateInApp, pickClub, signIn } from "./demo";

// T-044a 완료 기준 (docs/audits/2026-12-10-conformance-audit.md 3.3-7, SCR-208·211, FR-A12·B13·H02, FLOW-06)
// 굿샷 11월 월례회(결과·시상 확정됨): 순위(목업 Ranking 목록) → 네트 근거 → 결과 글·이미지 카드 → 시상 카드 → 회원도 시상 결과 확인.

const compareDir = join(resolve(__dirname, "../../.."), "artifacts/screens/compare");
const GOLF_NOVEMBER = "e0000000-0000-4000-8000-000000000002";
const GOLF_CLUB = "위시티 자이 굿샷";

async function shot(page: Page, name: string) {
  mkdirSync(compareDir, { recursive: true });
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(compareDir, name) });
}

/** 화면 아래까지 한 장으로 */
async function captureFull(page: Page, name: string) {
  const viewport = page.viewportSize()!;
  const hidden = await page.evaluate(() =>
    Math.max(
      0,
      ...Array.from(document.querySelectorAll<HTMLElement>("div"))
        .filter((el) => /(auto|scroll)/.test(getComputedStyle(el).overflowY))
        .map((el) => el.scrollHeight - el.clientHeight),
    ),
  );
  await page.setViewportSize({ width: viewport.width, height: viewport.height + hidden });
  await shot(page, name);
  await page.setViewportSize(viewport);
}

async function saveImage(page: Page, file: string, pattern: RegExp) {
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "이미지 저장", exact: true }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(pattern);
  await download.saveAs(join(compareDir, file));
  await expect(page.getByText("이미지를 저장했어요. 단톡방에 올려 주세요")).toBeVisible();
}

async function copyText(page: Page) {
  await page.getByRole("button", { name: "글로 공유", exact: true }).click();
  await expect(page.getByText("글을 복사했어요. 단톡방에 붙여 넣으세요")).toBeVisible();
  return page.evaluate(() => navigator.clipboard.readText());
}

test.describe("월례회 결과·시상 카드 (T-044a)", () => {
  test.describe.configure({ mode: "serial" });

  test.beforeAll(() => {
    if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
  });

  test("순위표에서 결과 글·이미지 카드를, 시상 화면에서 시상 카드를 공유한다", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await signIn(page);
    await pickClub(page, GOLF_CLUB);
    await navigateInApp(page, `/tournament/${GOLF_NOVEMBER}`);

    await expect(page.getByRole("heading", { name: "월례회 순위" })).toBeVisible();
    await expect(page.getByText(/^11월 월례회 · 11월 \d+일 \(.\)$/)).toBeVisible();
    await expect(page.getByRole("tab", { name: "그로스" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(page.getByRole("tab", { name: "네트" })).toHaveAttribute("aria-selected", "false");
    await expect(page.getByLabel(/^1위 .+, \d+타, 네트 \d+$/)).toBeVisible();
    await expect(page.getByRole("heading", { name: "시상" })).toBeVisible();
    await expect(page.getByLabel(/^메달리스트: .+ \(트로피\)$/)).toBeVisible();
    await expect(page.getByLabel(/^롱기스트: 강지훈 \(골프공\)$/)).toBeVisible();
    await shot(page, "SCR-208-gross.png");

    await page.getByRole("tab", { name: "네트" }).click();
    await expect(page.getByRole("tab", { name: "네트" })).toHaveAttribute("aria-selected", "true");
    await expect(
      page.getByLabel(/^1위 .+, \d+타, 그로스 \d+ · 핸디 [\d.]+ \(.+ 핸디\)$/),
    ).toBeVisible();
    await captureFull(page, "SCR-208-net-full.png");

    const text = await copyText(page);
    expect(text).toMatch(
      /^\[위시티 자이 굿샷\] 11월 월례회 결과\n11월 \d+일 \(.\)\n\n네트 순위\n1\. /,
    );
    expect(text).toContain("\n\n시상\n");
    expect(text).toContain("롱기스트: 강지훈 (골프공)");
    writeFileSync(join(compareDir, "SCR-208-share.txt"), `${text}\n`);
    await saveImage(page, "SCR-208-card.png", /^결과-\d{4}-\d{2}-\d{2}\.png$/);

    await navigateInApp(page, `/tournament/${GOLF_NOVEMBER}/awards`);
    await expect(page.getByRole("heading", { name: "시상 결과" })).toBeVisible();
    await expect(page.getByLabel(/^네트 우승: .+ \(상품권 10만 원\)$/)).toBeVisible();
    await expect(page.getByRole("button", { name: "시상 확정" })).toHaveCount(0);
    const awardsText = await copyText(page);
    expect(awardsText).toMatch(/^\[위시티 자이 굿샷\] 11월 월례회 시상\n/);
    writeFileSync(join(compareDir, "SCR-211-share.txt"), `${awardsText}\n`);
    await saveImage(page, "SCR-211-card.png", /^시상-\d{4}-\d{2}-\d{2}\.png$/);
  });

  test("회원은 일정 상세에서 시상 결과로 들어가 확정된 시상만 본다", async ({ page }) => {
    await signIn(page, demoEmail(6));
    await pickClub(page, GOLF_CLUB);
    await navigateInApp(page, `/event/${GOLF_NOVEMBER}`);
    await expect(page.getByRole("button", { name: "시상 미리보기·확정" })).toHaveCount(0);
    await page.getByRole("button", { name: "시상 결과" }).click();
    await expect(page.getByRole("heading", { name: "시상 결과" })).toBeVisible();
    await expect(page.getByLabel(/^롱기스트: 강지훈 \(골프공\)$/)).toBeVisible();
    await expect(page.getByRole("button", { name: "다시 계산" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "이미지로 공유" })).toBeVisible();
    await shot(page, "SCR-211-member.png");
  });
});

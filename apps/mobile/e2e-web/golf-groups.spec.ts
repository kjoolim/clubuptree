import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { expect, test, type Page } from "@playwright/test";

import { anonKey, demoEmail, navigateInApp, pickClub, signIn } from "./demo";

// T-043a 완료 기준 (docs/audits/2026-12-10-conformance-audit.md 3.3-3, SCR-206, FR-B13·B15·B17)
// 굿샷 데모 데이터로 조편성 → 카톡 공유 글·이미지 카드 캡처, 회원은 "내 조"를 본다.

const compareDir = join(resolve(__dirname, "../../.."), "artifacts/screens/compare");
const DECEMBER_TOURNAMENT = "e0000000-0000-4000-8000-000000000003";
const GOLF_CLUB = "위시티 자이 굿샷";

async function shot(page: Page, name: string) {
  mkdirSync(compareDir, { recursive: true });
  await page.evaluate(() => {
    for (const el of Array.from(document.querySelectorAll<HTMLElement>("div"))) el.scrollTop = 0;
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(compareDir, name) });
}

test.describe("골프 조편성 (T-043a)", () => {
  test.describe.configure({ mode: "serial" });

  test.beforeAll(() => {
    if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
  });

  test("일정 상세에서 조편성 → 실제 핸디로 자동 → 티타임 → 확정 → 글·이미지 공유", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await signIn(page);
    await pickClub(page, GOLF_CLUB);

    // FR-B18: 클럽 설정의 골프 출발 기본값 — 4조 이상이면 두 코스로 바꿔 둔다
    await navigateInApp(page, "/club/settings");
    await page.getByRole("button", { name: /^골프 티오프 기본값, 7분 간격/ }).click();
    await expect(page.getByText("7분", { exact: true })).toBeVisible();
    await expect(page.getByText("5조 이상", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "두 코스 출발 기준 1조 줄이기" }).click();
    await expect(page.getByText("4조 이상", { exact: true })).toBeVisible();
    await page.screenshot({ path: join(compareDir, "SCR-424-golf.png") });
    await page.getByRole("button", { name: "닫기" }).last().click();

    await navigateInApp(page, `/event/${DECEMBER_TOURNAMENT}`);
    await expect(page.getByRole("button", { name: "편짜기", exact: true })).toHaveCount(0);
    await shot(page, "SCR-102-golf.png");
    await page.getByRole("button", { name: "조편성 하기", exact: true }).click();
    await page.waitForURL(`**/event/${DECEMBER_TOURNAMENT}/groups`);
    await expect(page.getByText("티타임·시작 코스")).toBeVisible();

    // 고정 24가 아니라 회원마다 다른 클럽 핸디캡(스크린)을 쓴다
    const handicaps = await page
      .getByRole("button", { name: /, 핸디 [\d.]+$/ })
      .evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")?.split("핸디 ")[1]));
    expect(new Set(handicaps).size).toBeGreaterThan(3);

    await page.getByRole("button", { name: "한 조 4명" }).click();
    await expect(page.getByRole("button", { name: "한 조 4명" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    // 데모 시트가 이미 전원 배정이라, 자동 결과가 도착한 뒤에 조장을 지정해야 덮어쓰이지 않는다
    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/functions/v1/groups-balance") && r.ok()),
      page.getByRole("tab", { name: "자동" }).click(),
    ]);
    await expect(page.getByText(/조 평균 핸디 차 [\d.]+ ·/)).toBeVisible();
    await expect(page.getByText("미배정 0명")).toBeVisible();
    await expect(page.getByRole("tab", { name: "자동" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("tab", { name: "수동" })).toHaveAttribute("aria-selected", "false");

    // 조장 지정: 1조 첫 회원을 눌러 조장으로
    await page
      .getByLabel("1조", { exact: true })
      .getByRole("button", { name: /, 핸디 / })
      .first()
      .click();
    await page.getByRole("button", { name: "조장으로", exact: true }).click();
    await expect(
      page.getByLabel("1조", { exact: true }).getByRole("button", { name: /, 조장, / }),
    ).toHaveCount(1);

    // 4조 = 클럽 기준(4조 이상) → 시작 방식을 고르지 않아도 두 코스, 티 간격은 클럽 기본 7분
    await expect(page.getByText("클럽 설정: 4조 이상이면 두 코스로 출발해요")).toBeVisible();
    await page.getByRole("button", { name: "조별 티타임 채우기", exact: true }).click();
    await expect(page.getByLabel("3조 시작 코스")).toHaveValue("OUT");
    await expect(page.getByLabel("4조 시작 코스")).toHaveValue("IN");
    await shot(page, "SCR-206-edit.png");

    await page.getByRole("button", { name: /^(조편성 확정|고친 내용으로 다시 확정)$/ }).click();
    await expect(page.getByText("조편성을 확정했어요")).toBeVisible();
    await expect(page.getByRole("switch", { name: "공유할 때 핸디 표시" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await shot(page, "SCR-206-final.png");

    // 웹 공유 시트가 없는 브라우저(카톡 인앱 등) → 글은 복사
    await page.getByRole("button", { name: "글로 공유", exact: true }).click();
    await expect(page.getByText("글을 복사했어요. 단톡방에 붙여 넣으세요")).toBeVisible();
    const text = await page.evaluate(() => navigator.clipboard.readText());
    expect(text).toMatch(new RegExp(`\\[${GOLF_CLUB}\\] \\d+월 월례회 조편성`));
    // 두 코스: 1조 OUT·2조 IN 같은 시각, 3조 OUT은 7분 뒤
    const tee = (n: number) =>
      text.match(new RegExp(`${n}조 · ((오전|오후) \\d+:\\d{2}) · (OUT|IN)`));
    expect(tee(1)?.[3]).toBe("OUT");
    expect(tee(2)?.[3]).toBe("IN");
    expect(tee(3)?.[3]).toBe("OUT");
    expect(tee(2)?.[1]).toBe(tee(1)?.[1]);
    const minutes = (label?: string) => {
      const [, ampm, h, m] = label?.match(/(오전|오후) (\d+):(\d{2})/) ?? [];
      return ((Number(h) % 12) + (ampm === "오후" ? 12 : 0)) * 60 + Number(m);
    };
    expect(minutes(tee(3)?.[1]) - minutes(tee(1)?.[1])).toBe(7);
    expect(tee(4)?.[1]).toBe(tee(3)?.[1]);
    expect(text).toContain("(조장)");
    expect(text).toMatch(/조 평균 핸디 차 [\d.]+/);
    writeFileSync(join(compareDir, "SCR-206-share.txt"), `${text}\n`);

    // 이미지 카드: 파일 공유를 못 하면 다운로드로 저장
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "이미지 저장", exact: true }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^조편성-\d{4}-\d{2}-\d{2}\.png$/);
    await download.saveAs(join(compareDir, "SCR-206-card.png"));
    await expect(page.getByText("이미지를 저장했어요. 단톡방에 올려 주세요")).toBeVisible();

    const [shared] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "이미지로 공유", exact: true }).click(),
    ]);
    expect(shared.suggestedFilename()).toMatch(/\.png$/);
  });

  test("회원은 일정 상세에서 내 조 보기로 확정된 조와 티타임을 본다", async ({ page }) => {
    await signIn(page, demoEmail(5));
    await pickClub(page, GOLF_CLUB);
    await navigateInApp(page, `/event/${DECEMBER_TOURNAMENT}`);
    await page.getByRole("button", { name: "내 조 보기", exact: true }).click();
    await page.waitForURL(`**/event/${DECEMBER_TOURNAMENT}/groups`);
    await expect(page.getByRole("heading", { name: "내 조" })).toBeVisible();
    await expect(page.getByLabel(/^내 조, \d+조$/)).toBeVisible();
    await expect(page.getByText(/평균 핸디/)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "조편성 확정" })).toHaveCount(0);
    await shot(page, "SCR-206-mine.png");
  });
});

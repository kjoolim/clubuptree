import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

import { expect, test, type Page } from "@playwright/test";

import { anonKey, navigateInApp, pickClub, signIn } from "./demo";

// T-020a 완료 기준 (docs/audits/2026-12-10-conformance-audit.md 3.3-1, SCR-403 → SCR-102)
// 화면에서 월례회를 만들면 일정 상세에 핸디·일괄 입력·순위·시상 진입이 보인다.

const compareDir = join(resolve(__dirname, "../../.."), "artifacts/screens/compare");

function ymd(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** 목업이 없는 SCR-403은 스크롤 전체를 한 장으로 남긴다(감사 3.4) */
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
  await page.waitForTimeout(400);
  mkdirSync(compareDir, { recursive: true });
  await page.screenshot({ path: join(compareDir, name) });
  await page.setViewportSize(viewport);
}

test.describe("일정 편집 (T-020a)", () => {
  test.beforeAll(() => {
    if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
  });

  test("월례회를 만들면 일정 상세에 핸디·일괄 입력·순위·시상 진입이 보인다", async ({ page }) => {
    await signIn(page);
    await pickClub(page, "위시티 자이 굿샷");
    await navigateInApp(page, "/event/new");

    const start = new Date();
    start.setDate(start.getDate() + 10);

    await page.getByRole("tab", { name: "월례회" }).click();
    // 월례회 기본은 매월·1년. 이 케이스는 한 번만 만들어 상세 진입을 본다
    await expect(page.getByRole("tab", { name: "매월" })).toHaveAttribute("aria-selected", "true");
    await page.getByRole("tab", { name: "안 함" }).click();
    await page.getByLabel("제목").fill("E2E 월례회");
    await page.getByLabel("시작 날짜").fill(ymd(start));
    await page.getByLabel("시작 시간").fill("07:00");
    // 끝·티타임은 시작 시간을 따라간다(기본 3시간)
    // 목록의 일정 시각("…오전 10:00:00")과 겹치지 않게 칸 값과 정확한 표시 글자로 본다
    await expect(page.getByLabel("끝나는 시간")).toHaveValue("10:00");
    await expect(page.getByText("오전 10:00", { exact: true })).toBeVisible();
    // 클럽 기본 장소가 미리 골라져 있다(T-020b). 이 일정은 직접 입력
    await expect(page.getByRole("button", { name: "레이크우드CC, 기본 장소" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.getByRole("button", { name: "다른 장소" }).click();
    await page.getByLabel("장소 이름").fill("자이 CC");
    await page.getByLabel("지도 링크").fill("https://map.naver.com/p/e2e");
    await page.getByLabel("정원(최대 참석 인원)", { exact: true }).fill("24");
    await expect(page.getByRole("button", { name: "전날 오후 6시" })).toBeVisible();
    await page.getByRole("button", { name: "필드" }).click();
    await page.getByLabel("코스·매장").fill("자이 CC 동·서");
    await page.getByLabel("첫 티타임").fill("07:12");
    await page.getByRole("button", { name: "박총무" }).click();
    await expect(page.getByLabel("첫 티타임")).toHaveValue("07:12");
    await expect(page.getByText("오전 7:12", { exact: true })).toBeVisible();

    await captureFull(page, "SCR-403-tournament-full.png");

    await page.getByRole("button", { name: "저장", exact: true }).click();

    await expect(page.getByText("일정을 만들었어요")).toBeVisible();
    await expect(page.getByRole("button", { name: "조편성 하러 가기" })).toBeVisible();
    await page.screenshot({ path: join(compareDir, "SCR-403-saved.png") });
    await page.getByRole("button", { name: "일정 보기" }).click();

    await expect(page.getByText("E2E 월례회").first()).toBeVisible();
    for (const entry of ["월례회 순위", "대회 핸디", "성적 일괄 입력", "시상 미리보기·확정"]) {
      await expect(page.getByRole("button", { name: entry })).toBeVisible();
    }

    await page.getByRole("button", { name: "일정 수정" }).click();
    // 상세 화면의 '일정 수정' 버튼 글자가 스택에 남아 hidden이어도 .first()에 잡힌다.
    // 편집 화면 헤더(heading)가 보일 때까지 기다려 전환 완료를 확인한다 (SCR-403).
    await expect(page.getByRole("heading", { name: "일정 수정" })).toBeVisible();
    await expect(page.getByLabel("제목")).toHaveValue("E2E 월례회");
    await expect(page.getByLabel("시작 날짜")).toHaveValue(ymd(start));
    await expect(page.getByLabel("첫 티타임")).toHaveValue("07:12");
    await expect(page.getByText("순위·핸디·시상까지 관리하는 대회예요")).toBeVisible();
  });
});

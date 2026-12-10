import { expect, test } from "@playwright/test";

import { anonKey, navigateInApp, pickClub, signIn } from "./demo";

// T-020a 완료 기준 (docs/audits/2026-12-10-conformance-audit.md 3.3-1, SCR-403 → SCR-102)
// 화면에서 월례회를 만들면 일정 상세에 핸디·일괄 입력·순위·시상 진입이 보인다.

function localDateTime(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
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
    start.setHours(7, 0, 0, 0);
    const deadline = new Date(start);
    deadline.setDate(deadline.getDate() - 1);
    deadline.setHours(20, 0, 0, 0);

    await page.getByRole("tab", { name: "월례회" }).click();
    await page.getByLabel("제목").fill("E2E 월례회");
    await page.getByLabel("시작 일시").fill(localDateTime(start));
    await page.getByLabel("끝나는 시각").fill("12:30");
    await page.getByLabel("장소", { exact: true }).fill("자이 CC");
    await page.getByLabel("지도 링크").fill("https://map.naver.com/p/e2e");
    await page.getByLabel("정원").fill("24");
    await page.getByLabel("응답 마감").fill(localDateTime(deadline));
    await page.getByRole("button", { name: "필드" }).click();
    await page.getByLabel("코스·매장").fill("자이 CC 동·서");
    await page.getByLabel("첫 티타임").fill("07:12");
    await page.getByRole("button", { name: "박총무" }).click();

    await page.getByRole("button", { name: "저장", exact: true }).click();

    await expect(page.getByText("일정을 만들었어요")).toBeVisible();
    await expect(page.getByRole("button", { name: "조편성 하러 가기" })).toBeVisible();
    await page.getByRole("button", { name: "일정 보기" }).click();

    await expect(page.getByText("E2E 월례회").first()).toBeVisible();
    for (const entry of ["월례회 순위", "대회 핸디", "성적 일괄 입력", "시상 미리보기·확정"]) {
      await expect(page.getByRole("button", { name: entry })).toBeVisible();
    }

    await page.getByRole("button", { name: "일정 수정" }).click();
    await expect(page.getByText("일정 수정").first()).toBeVisible();
    await expect(page.getByLabel("제목")).toHaveValue("E2E 월례회");
    await expect(page.getByLabel("첫 티타임")).toHaveValue("07:12");
    await expect(page.getByText("순위·핸디·시상까지 관리하는 대회예요")).toBeVisible();
  });
});

import { expect, test, type Page } from "@playwright/test";

import { captureWithMockup } from "./compose";
import { anonKey, demoEmail, demoRest, navigateInApp, pickClub, signIn } from "./demo";

// T-049a 코스 정보 등록·수정 제안·직접 추가 (FR-B29, SCR-438b, 목업 CourseEdit, TC-GV-03):
// 데모 골프장 누리레이크GC는 코스 정보가 없다. 운영진(김운영)이 처음 등록하고, 어느 클럽에서도 운영진이 아닌 회원(데모 4번)은 수정 제안을 보낸다.

const NURI = "9d000000-0000-4000-8000-000000000003";

async function openSheet(page: Page) {
  await navigateInApp(page, "/record");
  await navigateInApp(page, "/match/new/golf");
  await page.getByRole("button", { name: "골프장 고르기" }).click();
}

test.describe("코스 정보 등록·수정 제안 (T-049a, SCR-438b)", () => {
  test.beforeAll(() => {
    if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
  });

  test("회원: 솔빛레이크CC 밸리 이름 바꾸기 제안을 보낸다", async ({ page }) => {
    await signIn(page, demoEmail(4));
    await pickClub(page, "위시티 자이 굿샷");
    await openSheet(page);
    await page.getByRole("button", { name: "필드" }).click();
    await page.getByLabel("골프장 이름", { exact: true }).fill("솔빛");
    await page.getByRole("button", { name: /^솔빛레이크CC, / }).click();
    await expect(page.getByRole("button", { name: "직접 추가하기 ›" })).toHaveCount(0);
    await page.getByRole("button", { name: "코스 정보가 틀렸나요? 수정 제안" }).click();

    await expect(page.getByText("코스 수정 제안")).toBeVisible();
    await expect(page.getByText("레이크 9홀 파36")).toBeVisible();
    await page.getByRole("button", { name: "어느 코스 밸리" }).click();
    await page.getByLabel("새 이름").fill("밸리 코스");
    await page.getByLabel("메모 (선택)").fill("올해 이름이 바뀌었어요");
    await page.getByRole("button", { name: "제안 보내기" }).click();
    await expect(page.getByText("제안을 보냈어요. 운영팀이 확인하면 반영돼요.")).toBeVisible();
  });

  test("운영진: 누리레이크GC에 코스 세 개를 등록한 뒤 전반·후반을 고른다 (TC-GV-03)", async ({
    page,
  }) => {
    await signIn(page);
    await pickClub(page, "위시티 자이 굿샷");
    await openSheet(page);
    await page.getByRole("button", { name: "필드" }).click();
    await page.getByLabel("골프장 이름", { exact: true }).fill("누리");
    await page.getByRole("button", { name: /^누리레이크GC, .*코스 정보 없음$/ }).click();
    await page.getByRole("button", { name: "코스 정보 등록" }).click();

    await expect(page.getByText("이 골프장의 코스를 처음 등록해요.")).toBeVisible();
    await page.getByLabel("코스 1 이름").fill("레이크");
    await page.getByLabel("코스 2 이름").fill("힐");
    await page.getByLabel("코스 3 이름").fill("포레스트");
    // 가로 넘침: toBeInViewport(부분)만으로는 홀·파·✕가 잘려도 통과할 수 있어 상자 전체를 본다.
    for (const label of ["코스 3 이름", "코스 3 홀", "코스 3 파"] as const) {
      const box = await page.getByLabel(label).boundingBox();
      expect(box, label).toBeTruthy();
      expect(box!.x, label).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width, label).toBeLessThanOrEqual(390);
    }
    const remove = await page.getByRole("button", { name: "코스 3 지우기" }).boundingBox();
    expect(remove).toBeTruthy();
    expect(remove!.x).toBeGreaterThanOrEqual(0);
    expect(remove!.x + remove!.width).toBeLessThanOrEqual(390);
    await expect(page.getByText("합계 27홀")).toBeVisible();
    await expect(page.getByText(/공공데이터 홀 수와 같아요 ✓/)).toBeVisible();
    await page.waitForTimeout(400);
    await captureWithMockup(page, {
      name: "SCR-438b-course-edit",
      title: "SCR-438b 코스 정보 등록 · 누리레이크GC 27홀",
      mockup: "CourseEdit",
    });

    await page.getByRole("button", { name: "등록하고 고르기" }).click();
    // 27홀은 자동 확정하지 않음 → 전반·후반을 직접 고른다
    await page.getByRole("button", { name: "전반 레이크" }).click();
    await page.getByRole("button", { name: "후반 힐" }).click();
    await page.getByRole("button", { name: "누리레이크GC · 레이크/힐 선택" }).click();
    await expect(page.getByLabel("코스", { exact: true })).toHaveValue("누리레이크GC · 레이크/힐");
    await expect(page.getByRole("button", { name: "기준타수 파 72, 바꾸기" })).toBeVisible();

    const courses = (await demoRest(
      `golf_venue_courses?select=name,holes,par,verified&venue_id=eq.${NURI}&order=sort`,
    )) as unknown[];
    expect(courses).toEqual([
      { name: "레이크", holes: 9, par: 36, verified: false },
      { name: "힐", holes: 9, par: 36, verified: false },
      { name: "포레스트", holes: 9, par: 36, verified: false },
    ]);

    // 다시 열면 확인 전 코스로 보이고, 등록 대신 수정 제안만 된다 (TC-GV-04)
    await page.getByRole("button", { name: "골프장 고르기" }).click();
    await page.getByLabel("골프장 이름", { exact: true }).fill("누리");
    await page.getByRole("button", { name: /^누리레이크GC, / }).click();
    await expect(page.getByText("확인 전 코스 정보예요. 운영팀이 확인하고 있어요.")).toBeVisible();
    await expect(page.getByRole("button", { name: "코스 정보 등록" })).toHaveCount(0);
  });

  test("운영진: 목록에 없는 스크린 매장을 직접 추가하면 바로 골라진다", async ({ page }) => {
    await signIn(page);
    await pickClub(page, "위시티 자이 굿샷");
    await openSheet(page);
    await page.getByRole("button", { name: "스크린" }).click();
    await page.getByLabel("골프장 이름", { exact: true }).fill("E2E 스크린점");
    await page.getByRole("button", { name: "직접 추가하기 ›" }).click();
    await expect(page.getByText("골프장 직접 추가")).toBeVisible();
    await expect(page.getByLabel("골프장 이름")).toHaveValue("E2E 스크린점");
    await page.getByLabel("시도").fill("경기");
    await page.getByLabel("시군구").fill("의정부시");
    await page.getByRole("button", { name: "추가하기" }).click();
    await expect(page.getByLabel("코스", { exact: true })).toHaveValue("E2E 스크린점");

    const venues = (await demoRest(
      `golf_venues?select=source,kind,verified&name=eq.${encodeURIComponent("E2E 스크린점")}`,
    )) as unknown[];
    expect(venues).toEqual([{ source: "user", kind: "screen", verified: false }]);
  });
});

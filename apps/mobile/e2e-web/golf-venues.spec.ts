import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

import { expect, test, type Page } from "@playwright/test";

import { captureWithMockup } from "./compose";
import { anonKey, demoRest, navigateInApp, pickClub, signIn } from "./demo";

// T-049 골프장 기초데이터 (FR-B28, SCR-438a, 목업 CourseSearch, TC-GV-07·09):
// 데모 골프장(솔빛레이크CC 레이크/밸리/마운틴, 하늘레이크CC 18홀, 누리레이크GC 코스 정보 없음)을
// 라운드 입력·장소 관리·일정 만들기에서 고른다. 굿샷 지역은 '경기 의정부'라 경기 골프장이 먼저 나온다.

const compareDir = join(resolve(__dirname, "../../.."), "artifacts/screens/compare");
const SOL = "9d000000-0000-4000-8000-000000000001";

async function typeScore(page: Page, digits: string) {
  for (const d of digits) await page.getByRole("button", { name: d, exact: true }).click();
}

async function searchAndOpen(page: Page, q: string, venue: string) {
  await page.getByLabel("골프장 이름", { exact: true }).fill(q);
  await page.getByRole("button", { name: new RegExp(`^${venue}, `) }).click();
}

test.describe("골프장 고르기 (T-049, SCR-438a)", () => {
  test.beforeAll(() => {
    if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
  });

  test.beforeEach(async ({ page }) => {
    await signIn(page);
    await pickClub(page, "위시티 자이 굿샷");
  });

  test("라운드 입력: 솔빛레이크CC 레이크/밸리를 고르면 코스·18홀·파 72가 채워지고 코스 연결과 함께 저장된다", async ({
    page,
  }) => {
    await navigateInApp(page, "/record");
    await navigateInApp(page, "/match/new/golf");
    await page.getByRole("button", { name: "골프장 고르기" }).click();
    await page.getByRole("button", { name: "필드" }).click();

    await page.getByLabel("골프장 이름", { exact: true }).fill("레이크");
    const rows = page.getByRole("button", { name: /레이크(CC|GC), / });
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toHaveAccessibleName(/^솔빛레이크CC, 경기 양주/);
    await expect(rows.nth(1)).toHaveAccessibleName(/^하늘레이크CC, 경기 화성/);
    await expect(rows.nth(2)).toHaveAccessibleName(/^누리레이크GC, .*코스 정보 없음$/);
    await expect(page.getByText("검색 결과 · 우리 동네 가까운 순")).toBeVisible();
    await expect(page.getByRole("button", { name: "검색어 지우기" })).toBeVisible();

    await rows.nth(0).click();
    // 27홀은 자동 선택 없음 → 전반·후반을 직접 고른다
    await expect(page.getByRole("button", { name: "전반 레이크" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await page.getByRole("button", { name: "전반 레이크" }).click();
    await page.getByRole("button", { name: "후반 밸리" }).click();
    await expect(page.getByRole("button", { name: "후반 밸리" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByText("18홀 파 72")).toBeVisible();
    await page.waitForTimeout(400);
    await captureWithMockup(page, {
      name: "SCR-438a-course-search",
      title: "SCR-438a 골프장 고르기 · 솔빛레이크CC 레이크/밸리",
      mockup: "CourseSearch",
    });

    await page.getByRole("button", { name: "솔빛레이크CC · 레이크/밸리 선택" }).click();
    await expect(page.getByLabel("코스", { exact: true })).toHaveValue(
      "솔빛레이크CC · 레이크/밸리",
    );
    await expect(page.getByRole("tab", { name: "필드", selected: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "기준타수 파 72, 바꾸기" })).toBeVisible();
    await typeScore(page, "85");
    await page.getByRole("button", { name: "저장하기" }).click();
    await expect(page.getByText("동반자 없이 저장했어요")).toBeVisible();

    const saved = (await demoRest(
      `golf_rounds?select=venue_id,front_course_id,back_course_id,holes,par,course_name&venue_id=eq.${SOL}`,
    )) as Array<Record<string, unknown>>;
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      holes: 18,
      par: 72,
      course_name: "솔빛레이크CC · 레이크/밸리",
    });
    expect(saved[0]!.front_course_id).toEqual(expect.any(String));
    expect(saved[0]!.back_course_id).toEqual(expect.any(String));
  });

  test("장소 관리: 솔빛CC에 골프장을 연결하면 코스 이름이 실제 코스명으로 바뀐다 (TC-GV-09)", async ({
    page,
  }) => {
    await navigateInApp(page, "/club/places");
    await page.getByRole("button", { name: /^솔빛CC, / }).click();
    await expect(page.getByLabel("장소 이름")).toHaveValue("솔빛CC");
    await page.getByRole("button", { name: "골프장 고르기" }).click();
    await searchAndOpen(page, "솔빛", "솔빛레이크CC");
    await page.getByRole("button", { name: "전반 레이크" }).click();
    await page.getByRole("button", { name: "후반 밸리" }).click();
    await page.getByRole("button", { name: "솔빛레이크CC · 레이크/밸리 선택" }).click();

    await expect(page.getByRole("button", { name: "솔빛레이크CC · 레이크/밸리 선택" })).toHaveCount(
      0,
    );
    await expect(page.getByText("연결한 골프장")).toBeVisible();
    await expect(page.getByLabel("첫째 코스 이름")).toHaveValue("레이크");
    await expect(page.getByLabel("둘째 코스 이름")).toHaveValue("밸리");
    await expect(page.getByLabel("장소 이름")).toHaveValue("솔빛CC");
    mkdirSync(compareDir, { recursive: true });
    await page.screenshot({ path: join(compareDir, "SCR-438-venue-linked.png") });
    await page.getByRole("button", { name: "저장", exact: true }).click();
    await page.waitForURL("**/club/places");

    const places = (await demoRest(
      `club_places?select=golf_venue_id,course_labels&name=eq.${encodeURIComponent("솔빛CC")}`,
    )) as Array<Record<string, unknown>>;
    expect(places).toEqual([{ golf_venue_id: SOL, course_labels: ["레이크", "밸리"] }]);
  });

  test("일정 만들기: 하늘레이크CC를 고르면 코스 칸에 이름 복사본이 들어가고 기본 장소는 그대로다", async ({
    page,
  }) => {
    await navigateInApp(page, "/event/new");
    await page.getByRole("button", { name: "골프장 고르기" }).click();
    await searchAndOpen(page, "하늘", "하늘레이크CC");
    await page.getByRole("button", { name: "하늘레이크CC 선택" }).click();
    await expect(page.getByLabel("코스·매장", { exact: true })).toHaveValue("하늘레이크CC");
    await expect(page.getByRole("button", { name: "레이크우드CC, 기본 장소" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });
});

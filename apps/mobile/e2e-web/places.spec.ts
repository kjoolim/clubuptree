import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

import { expect, test, type Page } from "@playwright/test";

import { anonKey, navigateInApp, pickClub, signIn } from "./demo";

// T-020b 완료 기준 (FR-A30, SCR-438·403): 기본 장소로 일정 만들기 → 이 일정만 다른 장소,
// 장소 이름을 고쳐 앞으로의 일정에 적용해도 따로 바꾼 일정은 그대로.
// 데모: 굿샷 기본 장소 레이크우드CC(다음 월례회 e…03이 사용), 솔빛CC, 골프존파크 위시티점, 보관 1개

const compareDir = join(resolve(__dirname, "../../.."), "artifacts/screens/compare");
const NEXT_TOURNAMENT = "e0000000-0000-4000-8000-000000000003";

function ymd(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

async function shot(page: Page, name: string) {
  mkdirSync(compareDir, { recursive: true });
  await page.screenshot({ path: join(compareDir, name) });
}

async function renamePlace(page: Page, from: string, to: string) {
  await navigateInApp(page, "/club/places");
  await page.getByRole("button", { name: new RegExp(`^${from}, 기본`) }).click();
  await expect(page.getByLabel("장소 이름")).toHaveValue(from);
  await page.getByLabel("장소 이름").fill(to);
  await page.getByRole("button", { name: "저장", exact: true }).click();
}

test.describe("장소 관리·기본 장소 (T-020b)", () => {
  test.beforeAll(() => {
    if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
  });

  test("기본 장소로 일정을 만들고 이 일정만 다른 장소로 바꾼다", async ({ page }) => {
    await signIn(page);
    await pickClub(page, "위시티 자이 굿샷");

    // 설정 > 장소 관리
    await navigateInApp(page, "/club/settings");
    await page.getByRole("button", { name: /^장소 관리/ }).click();
    await page.waitForURL("**/club/places");
    await expect(
      page.getByRole("button", { name: /^레이크우드CC, 기본, 지도 링크 있음 · 코스 OUT\/IN/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /^골프존파크 위시티점, 지도 링크 있음 · 화요 스크린/ }),
    ).toBeVisible();
    await expect(page.getByText("보관한 장소 1개")).toBeVisible();
    await expect(page.getByText(/이미 만든 앞으로의 일정 \d+개에도 적용할지/)).toBeVisible();

    // 일정 만들기: 기본 장소가 미리 골라져 있다
    await navigateInApp(page, "/event/new");
    const lake = page.getByRole("button", { name: "레이크우드CC, 기본 장소" });
    await expect(lake).toHaveAttribute("aria-pressed", "true");
    await expect(
      page.getByText("설정의 기본 장소가 미리 들어가요. 이 일정만 바꿀 수 있어요."),
    ).toBeVisible();
    await expect(page.getByLabel("장소 이름")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "옛 스크린 연습장" })).toHaveCount(0);
    await page.getByRole("button", { name: "다른 장소" }).scrollIntoViewIfNeeded();
    await shot(page, "SCR-403-place.png");

    const start = new Date();
    start.setDate(start.getDate() + 12);
    await page.getByLabel("제목").fill("E2E 장소 정기전");
    await page.getByLabel("시작 날짜").fill(ymd(start));
    await page.getByLabel("시작 시간").fill("09:00");
    await page.getByRole("button", { name: "저장", exact: true }).click();
    await page.getByRole("button", { name: "일정 보기" }).click();
    await page.waitForURL(/\/event\/[0-9a-f-]{36}$/);
    const eventPath = new URL(page.url()).pathname;
    await expect(page.getByText("레이크우드CC").first()).toBeVisible();

    // 이 일정만 솔빛CC로
    await page.getByRole("button", { name: "일정 수정" }).click();
    await expect(page.getByRole("button", { name: "레이크우드CC, 기본 장소" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.getByRole("button", { name: "솔빛CC" }).click();
    await expect(page.getByText("✓ 솔빛CC")).toBeVisible();
    await page.getByRole("button", { name: "저장", exact: true }).click();
    await page.waitForURL(`**${eventPath}`);
    await expect(page.getByText("솔빛CC").first()).toBeVisible();

    // 장소 이름을 고쳐 앞으로의 일정에 적용 → 다음 월례회는 바뀌고, 따로 바꾼 일정은 솔빛CC 그대로
    await renamePlace(page, "레이크우드CC", "레이크우드 컨트리클럽");
    await expect(
      page.getByRole("heading", { name: /^앞으로의 일정 \d+개에도 적용할까요\?$/ }),
    ).toBeVisible();
    await shot(page, "SCR-438-apply.png");
    await page.getByRole("button", { name: /^\d+개 일정에도 적용$/ }).click();
    await page.waitForURL("**/club/places");
    await expect(page.getByRole("button", { name: /^레이크우드 컨트리클럽, 기본/ })).toBeVisible();

    await navigateInApp(page, `/event/${NEXT_TOURNAMENT}`);
    await expect(page.getByText("레이크우드 컨트리클럽").first()).toBeVisible({
      timeout: 15_000,
    });
    await navigateInApp(page, eventPath);
    // 일정 id 연속 이동 후 포커스 reload가 끝날 때까지 (기본 5s로는 부족할 수 있음)
    await expect(page.getByText("솔빛CC").first()).toBeVisible({ timeout: 15_000 });

    // 다음 E2E를 위해 데모 이름으로 되돌린다
    await renamePlace(page, "레이크우드 컨트리클럽", "레이크우드CC");
    await page.getByRole("button", { name: /^\d+개 일정에도 적용$/ }).click();
    await page.waitForURL("**/club/places");
    await expect(page.getByRole("button", { name: /^레이크우드CC, 기본/ })).toBeVisible();
  });
});

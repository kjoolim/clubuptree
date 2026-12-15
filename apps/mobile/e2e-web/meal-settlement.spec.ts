import { expect, test } from "@playwright/test";

import { anonKey, demoRest, navigateInApp, pickClub, signIn } from "./demo";

// CLU-186 PR3: 정산 설정 → 고정 → 차액 0 → 확정

const GOLF_CLUB = "위시티 자이 굿샷";
const DECEMBER_TOURNAMENT = "e0000000-0000-4000-8000-000000000003";

test.beforeAll(() => {
  if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
});

test.describe("월례회 정산 설정·확정 (CLU-186)", () => {
  test("설정 → 금액 저장 → 확정", async ({ page }) => {
    const itemId = (await demoRest("rpc/upsert_event_item", {
      p_item: {
        event_id: DECEMBER_TOURNAMENT,
        kind: "dinner",
        title: "저녁 정산",
        sort_order: 5,
      },
    })) as string;

    await signIn(page);
    await pickClub(page, GOLF_CLUB);
    await navigateInApp(page, `/event/${DECEMBER_TOURNAMENT}/settlement/${itemId}`);
    await expect(page.getByRole("heading", { name: "정산" })).toBeVisible({ timeout: 15_000 });

    await page.getByRole("button", { name: "총무", exact: true }).click();
    // BottomActionBar hint도 '총액 …'로 시작해 getByLabel('총액')이 겹친다
    await page.getByRole("textbox", { name: "총액", exact: true }).fill("30000");
    await page.getByRole("button", { name: "설정 저장" }).click();
    await expect(page.getByText("설정을 저장했어요")).toBeVisible({ timeout: 10_000 });

    await expect(page.getByRole("heading", { name: "1인당 금액" })).toBeVisible();
    const switches = page.getByRole("switch");
    await expect(switches.first()).toBeVisible({ timeout: 10_000 });

    await page.getByRole("button", { name: "금액 저장" }).click();
    await expect(page.getByText(/저장했어요|차액이 있어요|장부 정정/)).toBeVisible({
      timeout: 10_000,
    });

    // 차액이 없으면 확정 시트 → 확정 (웹 Alert.alert 미사용)
    const confirm = page.getByRole("button", { name: "정산 확정" });
    await expect(confirm).toBeEnabled();
    await confirm.click();
    await expect(page.getByRole("heading", { name: "정산을 확정할까요?" })).toBeVisible({
      timeout: 10_000,
    });
    await page.getByRole("button", { name: "확정", exact: true }).click();
    await expect(page.getByText("정산을 확정했어요")).toBeVisible({ timeout: 15_000 });
  });
});

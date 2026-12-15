import { expect, test } from "@playwright/test";

import { anonKey, demoEmail, demoRest, navigateInApp, pickClub, signIn } from "./demo";

// CLU-186 PR2: 라운드 체크 해제 → 요약 반영 → 조편성에서 제외

const GOLF_CLUB = "위시티 자이 굿샷";
const DECEMBER_TOURNAMENT = "e0000000-0000-4000-8000-000000000003";
const MEMBER_NAME = "정현우";

test.beforeAll(() => {
  if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
});

test.describe("월례회 구성·식사 응답 (CLU-186)", () => {
  test.describe.configure({ mode: "serial" });

  test("라운드 빠짐 → 요약에서 라운드 제외 · 조편성 대상에서도 빠진다", async ({ page, browser }) => {
    // 운영진이 저녁을 먼저 넣어 요약이 비지 않게 한다
    await demoRest("rpc/upsert_event_item", {
      p_item: {
        event_id: DECEMBER_TOURNAMENT,
        kind: "dinner",
        title: "저녁",
        sort_order: 2,
      },
    });

    const items = (await demoRest("rpc/list_event_items", {
      p_event_id: DECEMBER_TOURNAMENT,
    })) as { id: string; kind: string; title: string }[];
    const round = items.find((i) => i.kind === "round");
    expect(round).toBeTruthy();

    await signIn(page, demoEmail(5));
    await pickClub(page, GOLF_CLUB);
    await navigateInApp(page, `/event/${DECEMBER_TOURNAMENT}/items`);
    await expect(page.getByRole("heading", { name: "일정 구성" })).toBeVisible({
      timeout: 15_000,
    });

    const roundSwitch = page.getByRole("switch", { name: `${round!.title} 참석` });
    await expect(roundSwitch).toBeVisible();
    if ((await roundSwitch.getAttribute("aria-checked")) === "true") {
      await roundSwitch.click();
    }
    await expect(page.getByText("빠짐").first()).toBeVisible({ timeout: 10_000 });

    await navigateInApp(page, `/event/${DECEMBER_TOURNAMENT}`);
    await expect(
      page.getByRole("button", { name: "구성·식사 수정" }).or(
        page.getByRole("link", { name: /참석 · / }),
      ),
    ).toBeVisible({ timeout: 15_000 });
    const summary = page.getByText(/참석 · /);
    if (await summary.count()) {
      await expect(summary.first()).not.toContainText("라운드");
      await expect(summary.first()).toContainText("저녁");
    }

    const admin = await browser.newPage();
    await signIn(admin);
    await pickClub(admin, GOLF_CLUB);
    await navigateInApp(admin, `/event/${DECEMBER_TOURNAMENT}/groups`);
    await expect(admin.getByRole("heading", { name: "골프 조편성" })).toBeVisible({
      timeout: 15_000,
    });
    await expect(admin.getByText(/출석 \d+명/)).toBeVisible();
    // 라운드 불참이면 조 후보 버튼에 이름이 없다
    await expect(admin.getByRole("button", { name: MEMBER_NAME, exact: true })).toHaveCount(0);

    await admin.close();
  });
});

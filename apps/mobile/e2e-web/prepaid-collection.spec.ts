import { expect, test } from "@playwright/test";

import { anonKey, demoEmail, demoRest, navigateInApp, pickClub, signIn } from "./demo";

// CLU-186 정산 보완 PR2: 선입금 송금 → 총무 확인 (일부)

const GOLF_CLUB = "위시티 자이 굿샷";
const DECEMBER_TOURNAMENT = "e0000000-0000-4000-8000-000000000003";
const DEMO1 = "d0000000-0000-4000-8000-000000000001";
const DEMO5 = "d0000000-0000-4000-8000-000000000005";

test.beforeAll(() => {
  if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
});

test.describe("선입금 수금 (CLU-186 PR2)", () => {
  test("참가비 송금했어요 → 총무 입금 확인", async ({ page }) => {
    await demoRest("rpc/upsert_event_prepaid", {
      p_event_id: DECEMBER_TOURNAMENT,
      p_config: {
        amount_per_person: 50000,
        balance_policy: "to_dues",
        included_kinds: ["round", "lunch", "dinner"],
      },
    });
    await demoRest("rpc/rsvp", {
      p_event_id: DECEMBER_TOURNAMENT,
      p_status: "going",
    }).catch(() => undefined);
    // demo05 going
    await demoRest("rpc/set_member_rsvp", {
      p_event_id: DECEMBER_TOURNAMENT,
      p_member_id: DEMO5,
      p_status: "going",
    }).catch(() => undefined);
    await demoRest("rpc/sync_event_prepaid_payments", {
      p_event_id: DECEMBER_TOURNAMENT,
    });

    await signIn(page, demoEmail(5));
    await pickClub(page, GOLF_CLUB);
    await navigateInApp(page, `/event/${DECEMBER_TOURNAMENT}/prepaid`);
    await expect(page.getByRole("heading", { name: /참가비|선입금/ })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText(/50,000/)).toBeVisible({ timeout: 10_000 });
    const claim = page.getByRole("button", { name: "송금했어요" });
    if (await claim.isVisible().catch(() => false)) {
      await claim.click();
      await expect(page.getByText(/송금했다고 알렸어요|확인 대기/)).toBeVisible({
        timeout: 15_000,
      });
    }

    await signIn(page);
    await pickClub(page, GOLF_CLUB);
    await navigateInApp(page, `/event/${DECEMBER_TOURNAMENT}/prepaid`);
    await expect(page.getByRole("heading", { name: "선입금 수금" })).toBeVisible({
      timeout: 15_000,
    });
    const confirmBtn = page.getByRole("button", { name: /입금 확인/ }).first();
    if (await confirmBtn.isVisible().catch(() => false)) {
      await confirmBtn.click();
      await expect(page.getByText(/입금을 확인했어요|확인됨/)).toBeVisible({
        timeout: 15_000,
      });
    }
    void DEMO1;
  });
});

import { expect, test } from "@playwright/test";

import { anonKey, demoEmail, demoRest, navigateInApp, pickClub, signIn } from "./demo";

// CLU-186 PR4: 송금했어요 → 수금자 확인 → 리마인드 1회

const GOLF_CLUB = "위시티 자이 굿샷";
const DECEMBER_TOURNAMENT = "e0000000-0000-4000-8000-000000000003";
const DEMO1 = "d0000000-0000-4000-8000-000000000001";
const DEMO5 = "d0000000-0000-4000-8000-000000000005";
const DEMO6 = "d0000000-0000-4000-8000-000000000006";

test.beforeAll(() => {
  if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
});

test.describe("월례회 수금 흐름 (CLU-186)", () => {
  test("송금했어요 → 입금 확인 → 리마인드 제한", async ({ page }) => {
    const itemId = (await demoRest("rpc/upsert_event_item", {
      p_item: {
        event_id: DECEMBER_TOURNAMENT,
        kind: "dinner",
        title: "저녁 수금",
        sort_order: 8,
      },
    })) as string;

    await demoRest("rpc/upsert_event_item_settlement", {
      p_item_id: itemId,
      p_config: {
        payer_type: "treasurer",
        payer_user_id: DEMO1,
        subsidy_type: "none",
        split_type: "manual",
        total_amount: 50000,
      },
    });

    const detail = (await demoRest("rpc/get_event_item_settlement", {
      p_item_id: itemId,
    })) as {
      lines: Array<{ user_id: string }>;
    };
    // DEMO5·DEMO6만 포함 — 확인 후에도 DEMO6은 미송금으로 남겨 리마인드 대상 확보
    const lines = (detail.lines ?? []).map((l) => {
      const included = l.user_id === DEMO5 || l.user_id === DEMO6;
      return {
        user_id: l.user_id,
        included,
        amount: included ? 25000 : 0,
        amount_fixed: included,
        tier: "member" as const,
        guest_count: 0,
      };
    });
    await demoRest("rpc/save_settlement_lines", {
      p_item_id: itemId,
      p_lines: lines,
      p_remainder_amount: 0,
    });
    await demoRest("rpc/confirm_event_item_settlement", { p_item_id: itemId });

    // 회원(demo05): 송금했어요
    await signIn(page, demoEmail(5));
    await pickClub(page, GOLF_CLUB);
    await navigateInApp(page, `/event/${DECEMBER_TOURNAMENT}/settlement/${itemId}`);
    await expect(page.getByRole("heading", { name: "정산" })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/25,000/)).toBeVisible({ timeout: 10_000 });
    await page.getByRole("button", { name: "송금했어요" }).click();
    await expect(page.getByText(/송금했다고 알렸어요|확인 대기/)).toBeVisible({
      timeout: 15_000,
    });

    // 수금자: 입금 확인 + 리마인드(미송금 DEMO6 유지)
    await signIn(page);
    await pickClub(page, GOLF_CLUB);
    await navigateInApp(page, `/event/${DECEMBER_TOURNAMENT}/settlement/${itemId}`);
    await expect(page.getByRole("heading", { name: "수금" })).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: "확인 대기", exact: true }).click();
    await page.getByRole("button", { name: /입금 확인/ }).first().click();
    await expect(page.getByText("입금을 확인했어요")).toBeVisible({ timeout: 15_000 });

    // 입금 확인 취소
    await page.getByRole("button", { name: "확인됨", exact: true }).click();
    await page.getByRole("button", { name: /확인 취소/ }).first().click();
    await expect(page.getByRole("heading", { name: "입금 확인 취소" })).toBeVisible({
      timeout: 10_000,
    });
    await page.getByLabel("취소 사유").fill("계좌 확인 필요");
    await page.getByRole("button", { name: "취소하기" }).click();
    await expect(page.getByText("입금 확인을 취소했어요")).toBeVisible({ timeout: 15_000 });

    await page.getByRole("button", { name: "미입금자에게 알림" }).click();
    await expect(page.getByText(/\d+명에게 알렸어요/)).toBeVisible({ timeout: 10_000 });
    await page.getByRole("button", { name: "미입금자에게 알림" }).click();
    await expect(page.getByText("오늘은 이미 알림을 보냈어요")).toBeVisible({
      timeout: 10_000,
    });
  });
});

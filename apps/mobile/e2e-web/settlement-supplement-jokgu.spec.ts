import { expect, test } from "@playwright/test";

import { anonKey, demoRest, navigateInApp, pickClub, signIn } from "./demo";

// CLU-186 PR4: 정액 현금형(족구) — 1인 2만원 → 현금 일괄 확인 → 실비 차액 장부

const JOKGU_CLUB = "위시티 족구";
const JOKGU_NEXT = "e0000000-0000-4000-8000-000000000011";
const DEMO1 = "d0000000-0000-4000-8000-000000000001";
const DEMO5 = "d0000000-0000-4000-8000-000000000005";
const DEMO6 = "d0000000-0000-4000-8000-000000000006";
const FLAT = 20_000;
const ACTUAL = 30_000; // 2명 × 2만 = 4만 수금, 실비 3만 → 잉여 1만
const SURPLUS = FLAT * 2 - ACTUAL;

test.beforeAll(() => {
  if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
});

test.describe("정산 보완 족구형 (CLU-186 PR4)", () => {
  test("정액 현금 일괄 확인 · 실비 차액 장부", async ({ page }) => {
    const clubRows = (await demoRest(
      `events?id=eq.${JOKGU_NEXT}&select=club_id`,
    )) as Array<{ club_id: string }>;
    const clubId = clubRows[0]!.club_id;

    await demoRest("rpc/update_club_settings", {
      p_club_id: clubId,
      p_patch: {
        settlement_preset: "flat_cash",
        settlement_preset_config: { flatAmount: FLAT, defaultMethod: "cash" },
      },
    });

    // 참석자 명시: 다른 spec·시드 순서와 무관하게 DEMO5·DEMO6만 정액 대상
    for (const uid of [DEMO5, DEMO6]) {
      await demoRest("rpc/set_member_rsvp", {
        p_event_id: JOKGU_NEXT,
        p_member_id: uid,
        p_status: "going",
      });
    }

    const itemId = (await demoRest("rpc/upsert_event_item", {
      p_item: {
        event_id: JOKGU_NEXT,
        kind: "other",
        title: `코트비 정액현금 ${Date.now()}`,
        sort_order: 30,
      },
    })) as string;

    await demoRest("rpc/upsert_event_item_settlement", {
      p_item_id: itemId,
      p_config: {
        payer_type: "treasurer",
        payer_user_id: DEMO1,
        subsidy_type: "none",
        split_type: "manual",
        total_amount: ACTUAL,
        settlement_mode: "flat_cash",
      },
    });

    const detail = (await demoRest("rpc/get_event_item_settlement", {
      p_item_id: itemId,
    })) as { lines: Array<{ user_id: string }> };
    const target = new Set([DEMO5, DEMO6]);
    // 시드에 없는 경우에도 두 명을 강제 포함
    const byId = new Map((detail.lines ?? []).map((l) => [l.user_id, l]));
    for (const uid of [DEMO5, DEMO6]) {
      if (!byId.has(uid)) byId.set(uid, { user_id: uid });
    }
    const lines = [...byId.values()].map((l) => {
      const included = target.has(l.user_id);
      return {
        user_id: l.user_id,
        included,
        amount: included ? FLAT : 0,
        amount_fixed: included,
        tier: "member" as const,
        guest_count: 0,
      };
    });
    expect(lines.filter((l) => l.included).map((l) => l.user_id).sort()).toEqual(
      [DEMO5, DEMO6].sort(),
    );

    await demoRest("rpc/save_settlement_lines", {
      p_item_id: itemId,
      p_lines: lines,
      p_remainder_amount: 0,
    });
    // 0113: flat_cash 확정은 실비≠정액합이어도 통과, 차액은 장부
    await demoRest("rpc/confirm_event_item_settlement", { p_item_id: itemId });

    for (const uid of [DEMO5, DEMO6]) {
      await demoRest("rpc/set_settlement_payment_method", {
        p_item_id: itemId,
        p_user_id: uid,
        p_method: "cash",
      });
    }

    await signIn(page);
    await pickClub(page, JOKGU_CLUB);
    await navigateInApp(page, `/event/${JOKGU_NEXT}/settlement/${itemId}`);
    await expect(page.getByRole("heading", { name: "수금" })).toBeVisible({ timeout: 15_000 });

    const selectCash = page.getByRole("checkbox", { name: /현금 선택/ });
    await expect(selectCash).toHaveCount(2, { timeout: 10_000 });
    await selectCash.nth(0).click();
    await selectCash.nth(1).click();
    const batch = page.getByRole("button", { name: /현금 받음 2명/ });
    await expect(batch).toBeVisible({ timeout: 10_000 });
    await batch.click();
    await expect(page.getByText("현금 2명 확인했어요")).toBeVisible({ timeout: 15_000 });

    // 확정 시 이미 잉여 장부가 있으면 record는 already; 없으면 삽입
    await demoRest("rpc/record_flat_cash_diff", {
      p_item_id: itemId,
      p_flat_per_person: FLAT,
    });
    const ledger = (await demoRest("rpc/list_club_ledger", {
      p_club_id: clubId,
    })) as Array<{ entry_type?: string; amount?: number; item_id?: string }>;
    const surplus = (ledger ?? []).filter(
      (e) => e.item_id === itemId && e.entry_type === "flat_cash_surplus",
    );
    expect(surplus.length).toBeGreaterThanOrEqual(1);
    expect(surplus.some((e) => e.amount === SURPLUS)).toBeTruthy();
  });
});

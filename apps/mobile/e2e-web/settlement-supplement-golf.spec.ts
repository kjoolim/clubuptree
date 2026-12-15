import { expect, test } from "@playwright/test";

import { anonKey, demoEmail, demoRest, navigateInApp, pickClub, signIn } from "./demo";

// CLU-186 PR4: 골프 월례회형 — 생성 → 참석 → 선입금 → 확인 → 라운드·저녁 정산 → 잔액 → 환급·되돌리기 → 장부 개별 링크

const GOLF_CLUB = "위시티 자이 굿샷";
const DEMO1 = "d0000000-0000-4000-8000-000000000001";
const DEMO5 = "d0000000-0000-4000-8000-000000000005";
const PREPAID = 50_000;
const ROUND_SHARE = 10_000;
const DINNER_SHARE = 20_000;
const BALANCE_REFUND = PREPAID - ROUND_SHARE - DINNER_SHARE; // 20_000

async function golfClubId(): Promise<string> {
  const rows = (await demoRest(
    `events?id=eq.e0000000-0000-4000-8000-000000000003&select=club_id`,
  )) as Array<{ club_id: string }>;
  return rows[0]!.club_id;
}

async function confirmSettlementFor(
  eventId: string,
  kind: "round" | "dinner",
  title: string,
  share: number,
  sortOrder: number,
): Promise<string> {
  let itemId: string;
  if (kind === "round") {
    const items = (await demoRest("rpc/list_event_items", {
      p_event_id: eventId,
    })) as Array<{ id: string; kind: string }>;
    const round = items.find((i) => i.kind === "round");
    expect(round).toBeTruthy();
    itemId = round!.id;
  } else {
    itemId = (await demoRest("rpc/upsert_event_item", {
      p_item: {
        event_id: eventId,
        kind,
        title,
        sort_order: sortOrder,
      },
    })) as string;
  }

  await demoRest("rpc/upsert_event_item_settlement", {
    p_item_id: itemId,
    p_config: {
      payer_type: "treasurer",
      payer_user_id: DEMO1,
      subsidy_type: "none",
      split_type: "manual",
      total_amount: share,
    },
  });
  const detail = (await demoRest("rpc/get_event_item_settlement", {
    p_item_id: itemId,
  })) as { lines: Array<{ user_id: string }> };
  const seen = new Set<string>();
  const lines = (detail.lines ?? []).map((l) => {
    seen.add(l.user_id);
    const isDemo5 = l.user_id === DEMO5;
    return {
      user_id: l.user_id,
      included: isDemo5,
      amount: isDemo5 ? share : 0,
      amount_fixed: isDemo5,
      tier: "member" as const,
      guest_count: 0,
    };
  });
  if (!seen.has(DEMO5)) {
    lines.push({
      user_id: DEMO5,
      included: true,
      amount: share,
      amount_fixed: true,
      tier: "member",
      guest_count: 0,
    });
  }
  const saved = (await demoRest("rpc/save_settlement_lines", {
    p_item_id: itemId,
    p_lines: lines,
    p_remainder_amount: 0,
  })) as { allocated_sum?: number };
  expect(saved.allocated_sum).toBe(share);
  await demoRest("rpc/confirm_event_item_settlement", { p_item_id: itemId });
  return itemId;
}

test.beforeAll(() => {
  if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
});

test.describe("정산 보완 골프형 (CLU-186 PR4)", () => {
  test("선입금 → 잔액 → 환급 완료·되돌리기 · 장부 개별 링크", async ({ page }) => {
    const clubId = await golfClubId();
    await demoRest("rpc/update_club_settings", {
      p_club_id: clubId,
      p_patch: {
        settlement_preset: "golf_monthly",
        settlement_preset_config: {
          prepaidAmount: PREPAID,
          prepaidBalancePolicy: "refund",
        },
      },
    });

    const starts = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const eventId = (await demoRest("rpc/upsert_event", {
      p_event: {
        club_id: clubId,
        title: `PR4 골프 선입금 ${Date.now()}`,
        kind: "tournament",
        starts_at: starts,
        place_name: "솔빛CC",
        capacity: 24,
      },
    })) as string;

    await demoRest("rpc/apply_event_settlement_preset", { p_event_id: eventId });
    // 프리셋 적용 후에도 잔액 정책·포함 항목을 명시 (E2E 고정)
    await demoRest("rpc/upsert_event_prepaid", {
      p_event_id: eventId,
      p_config: {
        amount_per_person: PREPAID,
        balance_policy: "refund",
        included_kinds: ["round", "lunch", "dinner"],
      },
    });
    await demoRest("rpc/set_member_rsvp", {
      p_event_id: eventId,
      p_member_id: DEMO5,
      p_status: "going",
    });
    await demoRest("rpc/sync_event_prepaid_payments", { p_event_id: eventId });

    // 회원: 송금했어요
    await signIn(page, demoEmail(5));
    await pickClub(page, GOLF_CLUB);
    await navigateInApp(page, `/event/${eventId}/prepaid`);
    await expect(page.getByRole("heading", { name: "참가비 선입금", exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText(/50,000/)).toBeVisible({ timeout: 10_000 });
    await page.getByRole("button", { name: "송금했어요" }).click();
    await expect(page.getByText("송금했다고 알렸어요", { exact: true })).toBeVisible({
      timeout: 15_000,
    });

    // 총무: 입금 확인
    await signIn(page);
    await pickClub(page, GOLF_CLUB);
    await navigateInApp(page, `/event/${eventId}/prepaid`);
    await expect(page.getByRole("heading", { name: "선입금 수금" })).toBeVisible({
      timeout: 15_000,
    });
    await page.getByRole("button", { name: "확인 대기", exact: true }).click();
    await page.getByRole("button", { name: /입금 확인/ }).first().click();
    await expect(page.getByText("입금을 확인했어요", { exact: true })).toBeVisible({
      timeout: 15_000,
    });

    // 라운드·저녁 총무 결제 정산 (합계 < 선입금 → 환급 잔액)
    await confirmSettlementFor(eventId, "round", "라운드", ROUND_SHARE, 0);
    await confirmSettlementFor(eventId, "dinner", "저녁 잔액", DINNER_SHARE, 20);

    await navigateInApp(page, `/event/${eventId}/prepaid`);
    await page.getByRole("button", { name: "행사 후 잔액 계산" }).click();
    await expect(
      page.getByText("1명 잔액을 계산했어요", { exact: true }),
    ).toBeVisible({ timeout: 15_000 });

    const prepaidDetail = (await demoRest("rpc/get_event_prepaid_detail", {
      p_event_id: eventId,
    })) as {
      payments: Array<{
        user_id: string;
        balance_amount: number | null;
        refund_status: string | null;
      }>;
    };
    const demo5Pay = prepaidDetail.payments.find((p) => p.user_id === DEMO5);
    expect(demo5Pay?.balance_amount).toBe(BALANCE_REFUND);
    // 0113: 잔액 계산(refund) → refund_status=pending (불참 없이도 환급 대기)
    expect(demo5Pay?.refund_status).toBe("pending");

    // 직전 「확인 대기」필터가 같은 라우트에 남으면 확인된 줄이 숨겨짐 → 확인됨으로 전환
    await page.getByRole("button", { name: "확인됨", exact: true }).click();
    await expect(
      page.getByText(`환급 ${BALANCE_REFUND.toLocaleString("ko-KR")}원`, { exact: true }),
    ).toBeVisible({ timeout: 10_000 });

    // 환급 대기 → 환급 완료 · 되돌리기 · 재저장
    await page.getByRole("button", { name: "환급 대기", exact: true }).click();
    await expect(page.getByRole("button", { name: /환급 처리|환급했어요/ }).first()).toBeVisible({
      timeout: 15_000,
    });
    await page.getByRole("button", { name: /환급 처리|환급했어요/ }).first().click();
    await expect(page.getByRole("heading", { name: "환급 완료" })).toBeVisible({
      timeout: 10_000,
    });
    const amountBox = page.getByLabel("환급 금액");
    await expect(amountBox).toBeVisible();
    await expect(amountBox).toHaveValue(String(BALANCE_REFUND));
    await page.getByRole("button", { name: "환급 완료로 저장" }).click();
    await expect(page.getByText("환급 완료로 저장했어요")).toBeVisible({ timeout: 15_000 });

    // refunded는 「환급 대기」필터에 없음 → 확인됨에서 되돌리기
    await page.getByRole("button", { name: "확인됨", exact: true }).click();
    await expect(page.getByRole("button", { name: /환급 되돌리기/ }).first()).toBeVisible({
      timeout: 15_000,
    });
    await page.getByRole("button", { name: /환급 되돌리기/ }).first().click();
    await expect(page.getByText("환급을 되돌렸어요")).toBeVisible({ timeout: 15_000 });

    await page.getByRole("button", { name: "환급 대기", exact: true }).click();
    await expect(page.getByRole("button", { name: /환급 처리|환급했어요/ }).first()).toBeVisible({
      timeout: 15_000,
    });
    await page.getByRole("button", { name: /환급 처리|환급했어요/ }).first().click();
    await expect(page.getByRole("heading", { name: "환급 완료" })).toBeVisible({
      timeout: 10_000,
    });
    await expect(page.getByLabel("환급 금액")).toHaveValue(String(BALANCE_REFUND));
    await page.getByRole("button", { name: "환급 완료로 저장" }).click();
    await expect(page.getByText("환급 완료로 저장했어요")).toBeVisible({ timeout: 15_000 });

    // 장부 개별 링크: prepaid_income · prepaid_refund 가 같은 prepaid_payment_id
    // (list_club_ledger는 payment_id를 안 주므로 테이블 직접 조회)
    const ledger = (await demoRest(
      `club_ledger_entries?event_id=eq.${eventId}&select=entry_type,amount,prepaid_payment_id,reverses_id`,
    )) as Array<{
      entry_type: string;
      amount: number;
      prepaid_payment_id: string | null;
      reverses_id: string | null;
    }>;
    const income = ledger.find(
      (e) => e.entry_type === "prepaid_income" && e.reverses_id == null,
    );
    const refund = ledger.find(
      (e) =>
        e.entry_type === "prepaid_refund" &&
        e.amount === BALANCE_REFUND &&
        e.reverses_id == null,
    );
    expect(income?.prepaid_payment_id).toBeTruthy();
    expect(refund?.prepaid_payment_id).toBeTruthy();
    expect(refund?.prepaid_payment_id).toBe(income?.prepaid_payment_id);
  });
});

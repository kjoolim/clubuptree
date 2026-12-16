import { expect, test } from "@playwright/test";

import { anonKey, demoEmail, demoRest, navigateInApp, pickClub, signIn } from "./demo";
import { clickRsvpAnswer, dismissInstallPromptIfShown, rsvpCard } from "./rsvpDetail";

// CLU-186 PR4: 임박 취소 — 확인 시트 → 대체 성공(환급) / 미대체(부담) / 운영진 면제

const GOLF_CLUB = "위시티 자이 굿샷";
const DEMO5 = "d0000000-0000-4000-8000-000000000005";
const DEMO6 = "d0000000-0000-4000-8000-000000000006";

async function golfClubId(): Promise<string> {
  const rows = (await demoRest(
    `events?id=eq.e0000000-0000-4000-8000-000000000003&select=club_id`,
  )) as Array<{ club_id: string }>;
  return rows[0]!.club_id;
}

async function makeLateEvent(title: string): Promise<string> {
  const clubId = await golfClubId();
  // 마감 3일 — starts_at을 내일로 두면 이미 마감 지남
  const starts = new Date(Date.now() + 20 * 60 * 60 * 1000).toISOString();
  const eventId = (await demoRest("rpc/upsert_event", {
    p_event: {
      club_id: clubId,
      title,
      kind: "tournament",
      starts_at: starts,
      place_name: "솔빛CC",
      capacity: 12,
    },
  })) as string;

  await demoRest("rpc/update_club_settings", {
    p_club_id: clubId,
    p_patch: {
      cancel_deadline_days: 3,
      late_cancel_policy: "substitute_first",
      late_cancel_percent: null,
      settlement_preset: "golf_monthly",
      settlement_preset_config: { prepaidAmount: 40000, prepaidBalancePolicy: "refund" },
    },
  });

  await demoRest("rpc/upsert_event_prepaid", {
    p_event_id: eventId,
    p_config: {
      amount_per_person: 40000,
      balance_policy: "refund",
      included_kinds: ["round"],
    },
  });

  for (const uid of [DEMO5, DEMO6]) {
    await demoRest("rpc/set_member_rsvp", {
      p_event_id: eventId,
      p_member_id: uid,
      p_status: "going",
    });
  }
  await demoRest("rpc/sync_event_prepaid_payments", { p_event_id: eventId });
  // 바로 확인(현금 등) 가능 — claimed 없이 confirmed
  await demoRest("rpc/confirm_prepaid_payment", {
    p_event_id: eventId,
    p_user_id: DEMO5,
  });
  return eventId;
}

test.beforeAll(() => {
  if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
});

test.describe("정산 보완 임박 취소 (CLU-186 PR4)", () => {
  test("대체 성공(환급)", async ({ page }) => {
    const eventId = await makeLateEvent(`임박취소 대체 ${Date.now()}`);

    await signIn(page, demoEmail(5));
    await pickClub(page, GOLF_CLUB);
    await navigateInApp(page, `/event/${eventId}`);
    // makeLateEvent가 이미 참석 → 칩 접힘. 「참석」칩 펼친 뒤 불참
    // 불참은 임박 취소 확인 뒤에 전송된다. 이 시점에는 SCR-508이 아직 없다
    await clickRsvpAnswer(page, "불참", "참석", { keepInstallPrompt: true });
    await expect(page.getByRole("heading", { name: "지금 취소할까요?" })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText(/대체 참가자를 구하면 환급/)).toBeVisible();
    await page.getByRole("button", { name: "불참으로 바꿀게요" }).click();
    // 카드·바 XP가 둘 다 「불참으로 응답했어요」를 포함 → 카드만
    await expect(rsvpCard(page)).toContainText("불참으로 응답했어요", { timeout: 15_000 });
    // 임박 취소 확인 뒤에야 첫 참석 기록이 남아 SCR-508이 뜬다 (FR-A17)
    await dismissInstallPromptIfShown(page);

    await signIn(page);
    await pickClub(page, GOLF_CLUB);
    await navigateInApp(page, `/event/${eventId}/prepaid`);
    await expect(page.getByRole("heading", { name: "임박 취소" })).toBeVisible({
      timeout: 15_000,
    });
    await page.getByRole("button", { name: "대체자 지정" }).first().click();
    await expect(page.getByRole("heading", { name: "대체 참가자 고르기" })).toBeVisible({
      timeout: 10_000,
    });
    const pick = page.getByRole("button", { name: /으로 대체/ }).first();
    await expect(pick).toBeVisible({ timeout: 10_000 });
    await pick.click();
    await expect(page.getByText("대체자를 지정했어요")).toBeVisible({ timeout: 15_000 });

    // 대체 성공 → 불참자 선입금 환급 대기
    await page.getByRole("button", { name: "환급 대기", exact: true }).click();
    await expect(page.getByRole("button", { name: /환급 처리|환급했어요/ }).first()).toBeVisible({
      timeout: 10_000,
    });
  });

  test("운영진 면제", async ({ page }) => {
    const eventId = await makeLateEvent(`임박취소 면제 ${Date.now()}`);
    await demoRest("rpc/set_member_rsvp", {
      p_event_id: eventId,
      p_member_id: DEMO5,
      p_status: "not_going",
    });

    await signIn(page);
    await pickClub(page, GOLF_CLUB);
    await navigateInApp(page, `/event/${eventId}/prepaid`);
    await expect(page.getByRole("heading", { name: "임박 취소" })).toBeVisible({
      timeout: 15_000,
    });
    await page.getByRole("button", { name: "면제" }).first().click();
    await expect(page.getByRole("heading", { name: "위약 면제" })).toBeVisible({
      timeout: 10_000,
    });
    await page.getByLabel("면제 사유").fill("부상으로 면제");
    await page.getByRole("button", { name: "면제하기" }).click();
    await expect(page.getByText("면제했어요")).toBeVisible({ timeout: 15_000 });
  });

  test("미대체 실패(부담)", async ({ page }) => {
    const eventId = await makeLateEvent(`임박취소 미대체 ${Date.now()}`);
    await demoRest("rpc/set_member_rsvp", {
      p_event_id: eventId,
      p_member_id: DEMO5,
      p_status: "not_going",
    });

    const clubId = await golfClubId();
    const past = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    await demoRest("rpc/upsert_event", {
      p_event: {
        id: eventId,
        club_id: clubId,
        title: "임박취소 미대체",
        kind: "tournament",
        starts_at: past,
        place_name: "솔빛CC",
        capacity: 12,
      },
    });
    const finalized = (await demoRest("rpc/finalize_late_cancel_unsubstituted", {
      p_event_id: eventId,
    })) as { charged?: number };
    expect(finalized.charged ?? 0).toBeGreaterThanOrEqual(1);

    const summary = (await demoRest("rpc/get_late_cancel_summary", {
      p_event_id: eventId,
    })) as { charged: number; pending_substitute: number };
    expect(summary.charged).toBeGreaterThanOrEqual(1);
    expect(summary.pending_substitute).toBe(0);

    await signIn(page);
    await pickClub(page, GOLF_CLUB);
    await navigateInApp(page, `/event/${eventId}/prepaid`);
    await expect(page.getByRole("heading", { name: "임박 취소" })).toBeVisible({
      timeout: 15_000,
    });
    // 미대체 확정 후 대기 목록 비움 (heading·요약과 겹치지 않게 exact)
    await expect(page.getByText("처리할 임박 취소가 없어요", { exact: true })).toBeVisible({
      timeout: 10_000,
    });

    const ledger = (await demoRest("rpc/list_club_ledger", {
      p_club_id: clubId,
    })) as Array<{ entry_type?: string; event_id?: string }>;
    expect(
      (ledger ?? []).some(
        (e) => e.event_id === eventId && e.entry_type === "late_cancel_fee",
      ),
    ).toBeTruthy();
  });
});

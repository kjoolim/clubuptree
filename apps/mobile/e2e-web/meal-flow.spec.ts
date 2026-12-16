import { expect, test } from "@playwright/test";

import { anonKey, demoEmail, demoRest, navigateInApp, pickClub, signIn } from "./demo";

// CLU-186 PR6: 월례회 생성(항목) → 응답·게스트 → 조편성 제외 → OCR → 정산(지원·고정·제외) → 송금·확인 → 장부

const GOLF_CLUB = "위시티 자이 굿샷";
const DECEMBER_TOURNAMENT = "e0000000-0000-4000-8000-000000000003";
const DEMO1 = "d0000000-0000-4000-8000-000000000001";
const DEMO5 = "d0000000-0000-4000-8000-000000000005";
const DEMO6 = "d0000000-0000-4000-8000-000000000006";
const MEMBER_NAME = "정현우";

const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test.beforeAll(() => {
  if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
});

async function mockMediaAndOcr(page: import("@playwright/test").Page) {
  await page.route("**/functions/v1/receipt-ocr", async (route) => {
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Headers":
            "authorization, x-client-info, apikey, content-type",
          "Access-Control-Allow-Methods": "POST, OPTIONS",
        },
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        store_name: "흐름 식당",
        date: "2026-12-15",
        total: 50000,
        currency: "KRW",
        items: [{ name: "정식", qty: 4, amount: 50000 }],
        needs_review: false,
        remaining: 19,
      }),
    });
  });

  await page.route("**/rest/v1/albums**", async (route) => {
    const method = route.request().method();
    if (method === "GET") {
      await route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
      return;
    }
    if (method === "POST") {
      await route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({
          id: "a1090000-0000-4000-8000-0000000000c1",
          club_id: "c0000000-0000-4000-8000-000000000001",
          event_id: DECEMBER_TOURNAMENT,
          title: "영수증",
          cover_media_id: null,
          visibility: "members",
          created_by: DEMO1,
          created_at: new Date().toISOString(),
        }),
      });
      return;
    }
    await route.continue();
  });

  const mediaId = "11090000-0000-4000-8000-0000000000c2";
  await page.route("**/functions/v1/media-upload-init", async (route) => {
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: { "Access-Control-Allow-Origin": "*" } });
      return;
    }
    const body = route.request().postDataJSON() as { files?: { client_id: string }[] };
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "Access-Control-Allow-Origin": "*" },
      body: JSON.stringify({
        reservation_id: "11090000-0000-4000-8000-0000000000c3",
        expires_at: new Date(Date.now() + 3_600_000).toISOString(),
        files: (body.files ?? []).map((f) => ({
          client_id: f.client_id,
          media_id: mediaId,
          uploads: {
            lg: { url: "memory://lg", headers: {} },
            th: { url: "memory://th", headers: {} },
          },
        })),
      }),
    });
  });
  await page.route("**/functions/v1/media-upload-complete", async (route) => {
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: { "Access-Control-Allow-Origin": "*" } });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "Access-Control-Allow-Origin": "*" },
      body: JSON.stringify({ ready: [mediaId], rejected: [] }),
    });
  });
  await page.route("**/rest/v1/rpc/attach_event_item_receipt", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify("11090000-0000-4000-8000-0000000000c4"),
    });
  });
  await page.route("**/rest/v1/rpc/list_event_item_receipts**", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
  });
}

test.describe("월례회 전체 흐름 (CLU-186 PR6)", () => {
  test.describe.configure({ mode: "serial" });

  test("라운드+점심+저녁 → 응답·조편성 → OCR → 정산 → 송금·장부", async ({ page, browser }) => {
    // 1) 월례회 항목: 라운드(기존) + 점심 + 저녁
    await demoRest("rpc/upsert_event_item", {
      p_item: {
        event_id: DECEMBER_TOURNAMENT,
        kind: "lunch",
        title: "점심 전체흐름",
        sort_order: 1,
        place_name: "골프장 식당",
      },
    });
    const dinnerId = (await demoRest("rpc/upsert_event_item", {
      p_item: {
        event_id: DECEMBER_TOURNAMENT,
        kind: "dinner",
        title: "저녁 전체흐름",
        sort_order: 12,
        place_name: "○○식당",
        starts_at: "2026-12-20T09:30:00Z",
      },
    })) as string;

    const items = (await demoRest("rpc/list_event_items", {
      p_event_id: DECEMBER_TOURNAMENT,
    })) as { id: string; kind: string; title: string }[];
    const round = items.find((i) => i.kind === "round");
    expect(round).toBeTruthy();

    // 2) 회원(demo05): 라운드 빠짐 · 저녁 참석 + 게스트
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

    const dinnerSwitch = page.getByRole("switch", { name: "저녁 전체흐름 참석" });
    await expect(dinnerSwitch).toBeVisible({ timeout: 10_000 });
    if ((await dinnerSwitch.getAttribute("aria-checked")) !== "true") {
      await dinnerSwitch.click();
    }
    const guestInc = page.getByRole("button", { name: "게스트 늘리기" });
    if (await guestInc.isVisible().catch(() => false)) {
      await guestInc.click();
    }

    // 3) 조편성: 라운드 빠진 회원 제외
    const admin = await browser.newPage();
    await signIn(admin);
    await pickClub(admin, GOLF_CLUB);
    await navigateInApp(admin, `/event/${DECEMBER_TOURNAMENT}/groups`);
    await expect(admin.getByRole("heading", { name: "골프 조편성" })).toBeVisible({
      timeout: 15_000,
    });
    await expect(admin.getByRole("button", { name: MEMBER_NAME, exact: true })).toHaveCount(0);
    await admin.close();

    // 4~7) 운영진: OCR → 정산(회비 1만 지원 + N분의1, 1명 고정·1명 제외) → 확정
    await signIn(page);
    await pickClub(page, GOLF_CLUB);
    await mockMediaAndOcr(page);
    await navigateInApp(page, `/event/${DECEMBER_TOURNAMENT}/settlement/${dinnerId}`);
    await expect(page.getByRole("heading", { name: "정산" })).toBeVisible({ timeout: 15_000 });

    const scan = page.getByRole("button", { name: "영수증 찍고 인식" });
    await expect(scan).toBeVisible({ timeout: 10_000 });
    const ocrResp = page.waitForResponse(
      (r) => r.url().includes("/functions/v1/receipt-ocr") && r.request().method() === "POST",
      { timeout: 45_000 },
    );
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), scan.click()]);
    await chooser.setFiles({
      name: "receipt.png",
      mimeType: "image/png",
      buffer: TINY_PNG,
    });
    await ocrResp;
    await expect(page.getByRole("heading", { name: "영수증 확인" })).toBeVisible({
      timeout: 15_000,
    });
    await page.getByRole("button", { name: "총액에 반영" }).click();
    await expect(page.getByText(/영수증을 반영|총액을 영수증/)).toBeVisible({
      timeout: 15_000,
    });

    await page.getByRole("button", { name: "총무", exact: true }).click();
    await page.getByRole("button", { name: "회비 1인당", exact: true }).click();
    await page.getByRole("textbox", { name: "지원 금액" }).fill("10,000");
    await page.getByRole("button", { name: "N분의 1", exact: true }).click();
    const totalBox = page.getByRole("textbox", { name: "총액", exact: true });
    await totalBox.fill("50,000");
    await page.getByRole("button", { name: "설정 저장" }).click();
    await expect(page.getByText("설정을 저장했어요")).toBeVisible({ timeout: 10_000 });

    // 확정 조건: included 금액 합 = total_amount(5만). DEMO5 고정 1.5만, DEMO6 제외, 나머지 재배분.
    const detail = (await demoRest("rpc/get_event_item_settlement", {
      p_item_id: dinnerId,
    })) as { lines: Array<{ user_id: string; amount: number }> };
    const TOTAL = 50_000;
    const lines = (detail.lines ?? []).map((l) => {
      if (l.user_id === DEMO6) {
        return {
          user_id: l.user_id,
          included: false,
          amount: 0,
          amount_fixed: false,
          tier: "member" as const,
          guest_count: 0,
        };
      }
      if (l.user_id === DEMO5) {
        return {
          user_id: l.user_id,
          included: true,
          amount: 15_000,
          amount_fixed: true,
          tier: "member" as const,
          guest_count: 1,
        };
      }
      return {
        user_id: l.user_id,
        included: true,
        amount: 0,
        amount_fixed: false,
        tier: "member" as const,
        guest_count: 0,
      };
    });
    const flexible = lines.filter((l) => l.included && !l.amount_fixed);
    const fixedSum = lines
      .filter((l) => l.included && l.amount_fixed)
      .reduce((s, l) => s + l.amount, 0);
    const pool = Math.max(0, TOTAL - fixedSum);
    const each = flexible.length ? Math.floor(pool / flexible.length) : 0;
    let rem = pool - each * flexible.length;
    for (const l of lines) {
      if (l.included && !l.amount_fixed) {
        l.amount = each + (rem > 0 ? 1 : 0);
        if (rem > 0) rem -= 1;
      }
    }
    const includedSum = lines
      .filter((l) => l.included)
      .reduce((s, l) => s + l.amount, 0);
    expect(includedSum).toBe(TOTAL);

    await demoRest("rpc/save_settlement_lines", {
      p_item_id: dinnerId,
      p_lines: lines,
      p_remainder_amount: 0,
    });
    await demoRest("rpc/confirm_event_item_settlement", { p_item_id: dinnerId });

    // 8) 회원 송금했어요
    await signIn(page, demoEmail(5));
    await pickClub(page, GOLF_CLUB);
    await navigateInApp(page, `/event/${DECEMBER_TOURNAMENT}/settlement/${dinnerId}`);
    await expect(page.getByRole("heading", { name: "정산" })).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: "송금했어요" }).click();
    await expect(page.getByText(/송금했다고 알렸어요|확인 대기/)).toBeVisible({
      timeout: 15_000,
    });

    // 9) 수금자 입금 확인
    await signIn(page);
    await pickClub(page, GOLF_CLUB);
    await navigateInApp(page, `/event/${DECEMBER_TOURNAMENT}/settlement/${dinnerId}`);
    await expect(page.getByRole("heading", { name: "수금" })).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: "확인 대기", exact: true }).click();
    await page.getByRole("button", { name: /입금 확인/ }).first().click();
    await expect(page.getByText("입금을 확인했어요")).toBeVisible({ timeout: 15_000 });

    // 10) 장부 자동 기록 (회비 지원)
    const ev = (await demoRest(
      `events?id=eq.${DECEMBER_TOURNAMENT}&select=club_id`,
    )) as { club_id: string }[];
    const clubId = Array.isArray(ev) ? ev[0]?.club_id : undefined;
    expect(clubId).toBeTruthy();
    const ledger = (await demoRest("rpc/list_club_ledger", {
      p_club_id: clubId,
    })) as Array<{ item_id?: string; entry_type?: string; amount?: number }>;
    const related = (ledger ?? []).filter((e) => e.item_id === dinnerId);
    expect(related.length).toBeGreaterThan(0);
    expect(related.some((e) => e.entry_type === "dues_expense")).toBeTruthy();

    // 11) 식당 인원 공유 — 일정 단위는 항목 선택, 카드는 해당 항목만
    await navigateInApp(page, `/event/${DECEMBER_TOURNAMENT}/items`);
    await page.getByRole("button", { name: "저녁 전체흐름 인원 공유" }).click();
    await expect(page.getByRole("heading", { name: "식당 인원 공유" })).toBeVisible({
      timeout: 10_000,
    });
    await expect(page.getByRole("button", { name: /이미지로 공유|글로 공유/ }).first()).toBeVisible();
    await page.getByRole("button", { name: "닫기" }).last().click();
    await page.getByRole("button", { name: "식당 인원 공유" }).first().click();
    await expect(page.getByText("공유할 항목을 골라 주세요")).toBeVisible();
    await expect(page.getByRole("button", { name: /이미지로 공유|글로 공유/ }).first()).toBeVisible();
  });
});

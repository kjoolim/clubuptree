import { expect, test } from "@playwright/test";

import { anonKey, demoEmail, demoRest, navigateInApp, pickClub, signIn } from "./demo";

// CLU-186 PR6 §11: 항목 체크 → 정산 설정 → 송금했어요 → 입금 확인 (+ OCR 목, 공유 카드)

const GOLF_CLUB = "위시티 자이 굿샷";
const DECEMBER_TOURNAMENT = "e0000000-0000-4000-8000-000000000003";
const DEMO1 = "d0000000-0000-4000-8000-000000000001";
const DEMO5 = "d0000000-0000-4000-8000-000000000005";

const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test.beforeAll(() => {
  if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
});

test.describe("월례회 전체 흐름 (CLU-186 PR6)", () => {
  test.describe.configure({ mode: "serial" });

  let itemId = "";

  test("항목 응답 → 정산 → 송금 → 입금 확인 · OCR 목 · 공유", async ({ page }) => {
    itemId = (await demoRest("rpc/upsert_event_item", {
      p_item: {
        event_id: DECEMBER_TOURNAMENT,
        kind: "dinner",
        title: "저녁 전체흐름",
        sort_order: 11,
      },
    })) as string;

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
          total: 40000,
          currency: "KRW",
          items: [{ name: "정식", qty: 4, amount: 40000 }],
          needs_review: false,
          remaining: 19,
        }),
      });
    });

    // 1) 회원: 저녁 참석 체크
    await signIn(page, demoEmail(5));
    await pickClub(page, GOLF_CLUB);
    await navigateInApp(page, `/event/${DECEMBER_TOURNAMENT}/items`);
    await expect(page.getByRole("heading", { name: "일정 구성" })).toBeVisible({
      timeout: 15_000,
    });
    const dinnerSwitch = page.getByRole("switch", { name: "저녁 전체흐름 참석" });
    await expect(dinnerSwitch).toBeVisible({ timeout: 10_000 });
    if ((await dinnerSwitch.getAttribute("aria-checked")) !== "true") {
      await dinnerSwitch.click();
    }
    await expect(dinnerSwitch).toHaveAttribute("aria-checked", "true", { timeout: 10_000 });

    // 2) 운영진: 정산 설정·확정
    await signIn(page);
    await pickClub(page, GOLF_CLUB);
    await navigateInApp(page, `/event/${DECEMBER_TOURNAMENT}/settlement/${itemId}`);
    await expect(page.getByRole("heading", { name: "정산" })).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: "총무", exact: true }).click();
    await page.getByRole("textbox", { name: "총액", exact: true }).fill("40000");
    await page.getByRole("button", { name: "설정 저장" }).click();
    await expect(page.getByText("설정을 저장했어요")).toBeVisible({ timeout: 10_000 });

    // OCR 목: 찍고 인식 → 총액 반영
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
            id: "a1090000-0000-4000-8000-0000000000b1",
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
    const mediaId = "11090000-0000-4000-8000-0000000000b2";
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
          reservation_id: "11090000-0000-4000-8000-0000000000b3",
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
        body: JSON.stringify("11090000-0000-4000-8000-0000000000b4"),
      });
    });
    await page.route("**/rest/v1/rpc/list_event_item_receipts**", async (route) => {
      await route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
    });

    const scan = page.getByRole("button", { name: "영수증 찍고 인식" });
    if (await scan.isVisible().catch(() => false)) {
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
    }

    // DEMO5만 포함해 1인 4만
    const detail = (await demoRest("rpc/get_event_item_settlement", {
      p_item_id: itemId,
    })) as { lines: Array<{ user_id: string }> };
    const lines = (detail.lines ?? []).map((l) => {
      const included = l.user_id === DEMO5;
      return {
        user_id: l.user_id,
        included,
        amount: included ? 40000 : 0,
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

    // 3) 회원 송금했어요
    await signIn(page, demoEmail(5));
    await pickClub(page, GOLF_CLUB);
    await navigateInApp(page, `/event/${DECEMBER_TOURNAMENT}/settlement/${itemId}`);
    await expect(page.getByRole("heading", { name: "정산" })).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: "송금했어요" }).click();
    await expect(page.getByText(/송금했다고 알렸어요|확인 대기/)).toBeVisible({
      timeout: 15_000,
    });

    // 4) 수금자 입금 확인
    await signIn(page);
    await pickClub(page, GOLF_CLUB);
    await navigateInApp(page, `/event/${DECEMBER_TOURNAMENT}/settlement/${itemId}`);
    await expect(page.getByRole("heading", { name: "수금" })).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: "확인 대기", exact: true }).click();
    await page.getByRole("button", { name: /입금 확인/ }).first().click();
    await expect(page.getByText("입금을 확인했어요")).toBeVisible({ timeout: 15_000 });

    // 5) 식당 인원 공유 시트
    await navigateInApp(page, `/event/${DECEMBER_TOURNAMENT}/items`);
    await expect(page.getByRole("heading", { name: "일정 구성" })).toBeVisible({
      timeout: 15_000,
    });
    await page.getByRole("button", { name: "식당 인원 공유" }).first().click();
    await expect(page.getByRole("heading", { name: "식당 인원 공유" })).toBeVisible({
      timeout: 10_000,
    });
    await expect(page.getByRole("button", { name: /이미지로 공유|글로 공유|공유/ }).first()).toBeVisible();
  });
});

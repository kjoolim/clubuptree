import { expect, test } from "@playwright/test";

import { anonKey, demoRest, navigateInApp, pickClub, signIn } from "./demo";

// CLU-186 PR5: 목 OCR → 확인 시트 → 총액 반영(업로드+attach)

const GOLF_CLUB = "위시티 자이 굿샷";
const DECEMBER_TOURNAMENT = "e0000000-0000-4000-8000-000000000003";
const DEMO1 = "d0000000-0000-4000-8000-000000000001";
const MEDIA = "11090000-0000-4000-8000-0000000000aa";
const ALBUM = "a1090000-0000-4000-8000-0000000000ab";
const RESERVATION = "11090000-0000-4000-8000-0000000000ac";
const RECEIPT_ROW = "11090000-0000-4000-8000-0000000000ad";

const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test.beforeAll(() => {
  if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
});

test.describe("월례회 영수증 OCR (CLU-186)", () => {
  test("목 OCR로 업로드 → 총액 반영", async ({ page }) => {
    const itemId = (await demoRest("rpc/upsert_event_item", {
      p_item: {
        event_id: DECEMBER_TOURNAMENT,
        kind: "dinner",
        title: "저녁 영수증",
        sort_order: 9,
      },
    })) as string;

    await demoRest("rpc/upsert_event_item_settlement", {
      p_item_id: itemId,
      p_config: {
        payer_type: "treasurer",
        payer_user_id: DEMO1,
        subsidy_type: "none",
        split_type: "equal",
        total_amount: 0,
      },
    });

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
          store_name: "목 식당",
          date: "2026-12-15",
          total: 52000,
          currency: "KRW",
          items: [{ name: "정식", qty: 4, amount: 52000 }],
          needs_review: false,
          remaining: 19,
        }),
      });
    });

    await page.route("**/rest/v1/albums**", async (route) => {
      const method = route.request().method();
      if (method === "GET") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([]),
        });
        return;
      }
      if (method === "POST") {
        await route.fulfill({
          status: 201,
          contentType: "application/json",
          body: JSON.stringify({
            id: ALBUM,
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

    await page.route("**/functions/v1/media-upload-init", async (route) => {
      if (route.request().method() === "OPTIONS") {
        await route.fulfill({ status: 204, headers: { "Access-Control-Allow-Origin": "*" } });
        return;
      }
      const body = route.request().postDataJSON() as {
        files?: { client_id: string }[];
      };
      const files = (body.files ?? []).map((f) => ({
        client_id: f.client_id,
        media_id: MEDIA,
        uploads: {
          lg: { url: "memory://lg", headers: {} },
          th: { url: "memory://th", headers: {} },
        },
      }));
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        headers: { "Access-Control-Allow-Origin": "*" },
        body: JSON.stringify({
          reservation_id: RESERVATION,
          expires_at: new Date(Date.now() + 3_600_000).toISOString(),
          files,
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
        body: JSON.stringify({ ready: [MEDIA], rejected: [] }),
      });
    });

    await page.route("**/rest/v1/rpc/attach_event_item_receipt", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(RECEIPT_ROW),
      });
    });

    await page.route("**/rest/v1/rpc/list_event_item_receipts**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          {
            id: RECEIPT_ROW,
            media_id: MEDIA,
            uploaded_by: DEMO1,
            ocr_json: { total: 52000 },
            created_at: new Date().toISOString(),
          },
        ]),
      });
    });

    await signIn(page);
    await pickClub(page, GOLF_CLUB);
    await navigateInApp(page, `/event/${DECEMBER_TOURNAMENT}/settlement/${itemId}`);
    await expect(page.getByRole("heading", { name: "정산" })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("heading", { name: "영수증" })).toBeVisible({ timeout: 10_000 });

    const scan = page.getByRole("button", { name: "영수증 찍고 인식" });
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
    await expect(page.getByText(/목 식당/)).toBeVisible();
    await page.getByRole("button", { name: "총액에 반영" }).click();
    await expect(page.getByText(/영수증을 반영|총액을 영수증/)).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole("textbox", { name: "총액", exact: true })).toHaveValue(
      "52,000",
      { timeout: 10_000 },
    );
  });
});

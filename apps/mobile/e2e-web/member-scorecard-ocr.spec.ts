import { expect, test, type Page } from "@playwright/test";
import { join } from "node:path";

import { anonKey, navigateInApp, pickClub, signIn } from "./demo";

// CLU-183: 회원 사진 스코어 입력 — OCR Edge는 목, 이름 연결 → 홀 채움 → 자동 저장

const GOLF_EVENT = "e0000000-0000-4000-8000-000000000003";
const FIXTURE = join(__dirname, "fixtures", "photo-00.png");

const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

async function typeScore(page: Page, digits: string) {
  for (const d of digits) await page.getByRole("button", { name: d, exact: true }).click();
}

async function createSumMatchWithEvent(page: Page) {
  await navigateInApp(page, `/match/new/golf?eventId=${GOLF_EVENT}`);
  await expect(page.getByRole("tab", { name: "스크린", selected: true })).toBeVisible({
    timeout: 15_000,
  });

  await page.getByRole("button", { name: "골프장 고르기" }).click();
  await page.getByRole("button", { name: "필드" }).click();
  await page.getByLabel("골프장 이름", { exact: true }).fill("레이크");
  await page.getByRole("button", { name: /^솔빛레이크CC, 경기 양주/ }).click();
  await page.getByRole("button", { name: "전반 레이크" }).click();
  await page.getByRole("button", { name: "후반 밸리" }).click();
  await page.getByRole("button", { name: "솔빛레이크CC · 레이크/밸리 선택" }).click();
  await expect(page.getByLabel("코스", { exact: true })).toHaveValue(
    "솔빛레이크CC · 레이크/밸리",
  );

  await typeScore(page, "90");
  await page.getByRole("button", { name: "저장하기" }).click();
  await expect(page.getByText("저장했어요")).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "경기 보기" }).click();
}

test.describe("회원 스코어 사진 입력 (CLU-183)", () => {
  test.beforeAll(() => {
    if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
  });

  test("사진으로 입력 → 이름 연결 → 저장", async ({ page }) => {
    await page.route("**/functions/v1/scorecard-ocr", async (route) => {
      const body = route.request().postDataJSON() as {
        mode?: string;
        holes?: number;
      };
      expect(body.mode).toBe("member");
      const holes = body.holes === 9 ? 9 : 18;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          rows: [
            {
              name: "김운영",
              // 합계 잠금 90과 맞춤 (18홀×5)
              holes: Array.from({ length: holes }, () => 5),
              confidence: {
                name: 0.95,
                holes: Array.from({ length: holes }, (_, i) => (i === 2 ? 0.4 : 0.9)),
              },
            },
          ],
          remaining: 2,
        }),
      });
    });

    await signIn(page);
    await pickClub(page, "위시티 자이 굿샷");
    await createSumMatchWithEvent(page);

    await expect(page.getByRole("button", { name: "홀별 입력하기" })).toBeVisible({
      timeout: 15_000,
    });
    await page.getByRole("button", { name: "홀별 입력하기" }).click();
    await expect(page.getByRole("heading", { name: "홀별 입력" })).toBeVisible({
      timeout: 15_000,
    });

    const photoBtn = page.getByRole("button", { name: "사진으로 입력" });
    await expect(photoBtn).toBeVisible({ timeout: 15_000 });

    const editRpc = page.waitForResponse(
      (r) => r.url().includes("/rest/v1/rpc/edit_golf_scores") && r.ok(),
      { timeout: 30_000 },
    );

    const [chooser] = await Promise.all([
      page.waitForEvent("filechooser"),
      photoBtn.click(),
    ]);
    try {
      await chooser.setFiles(FIXTURE);
    } catch {
      await chooser.setFiles({
        name: "scorecard.png",
        mimeType: "image/png",
        buffer: TINY_PNG,
      });
    }

    await expect(page.getByRole("heading", { name: "누구 스코어예요?" })).toBeVisible({
      timeout: 30_000,
    });
    await page.getByRole("button", { name: "나" }).click();

    await expect(page.getByLabel("나 5타")).toBeVisible({ timeout: 10_000 });
    await editRpc;
    await expect(page.getByText("홀 합이 기록된 합계와 달라요. 맞춰 주세요")).toHaveCount(0);
  });
});

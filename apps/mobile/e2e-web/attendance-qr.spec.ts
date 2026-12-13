import { expect, test } from "@playwright/test";

import { captureWithMockup } from "./compose";
import { anonKey, navigateInApp, pickClub, signIn } from "./demo";

// QR 이미지(SCR-404) + 회원 [QR로 출석] → /scan 뷰파인더(SCR-405, FR-A09, FLOW-03)
// 가짜 카메라 출석 E2E는 attendance-qr-camera.spec.ts (Chromium launch args)

const JOKGU_EVENT = "e0000000-0000-4000-8000-000000000011";

test.beforeAll(() => {
  if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
});

test("홈·일정 상세에서 QR로 출석 → 스캔 화면", async ({ page }) => {
  await signIn(page);
  await pickClub(page, "위시티 족구");

  await expect(page.getByRole("button", { name: "QR로 출석" })).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "QR로 출석" }).click();
  await expect(page.getByRole("heading", { name: "QR 출석" })).toBeVisible();
  await expect(page.getByRole("img", { name: "출석 QR 카메라" })).toBeVisible();
  await expect(page.getByRole("button", { name: "사진에서 읽기" })).toBeVisible();
  await expect(page.getByLabel("출석 코드")).toBeVisible();

  await page.waitForLoadState("networkidle");
  await captureWithMockup(page, {
    name: "SCR-405",
    title: "SCR-405 QR 출석 스캔 (실시간 뷰파인더)",
    mockup: "EventDetail",
  });

  await navigateInApp(page, `/event/${JOKGU_EVENT}`);
  await expect(page.getByRole("button", { name: "QR로 출석" })).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "QR로 출석" }).click();
  await expect(page.getByRole("heading", { name: "QR 출석" })).toBeVisible();
});

test("운영진 출석 QR 표시에 이미지가 있다", async ({ page }) => {
  await signIn(page);
  await pickClub(page, "위시티 족구");
  await navigateInApp(page, `/event/${JOKGU_EVENT}/attendance`);

  await expect(page.getByRole("heading", { name: "출석 체크" })).toBeVisible({ timeout: 15_000 });
  await page.getByRole("tab", { name: "QR 표시" }).click();
  await expect(page.getByLabel("출석 QR 코드")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByLabel("출석 QR 불러오는 중")).toHaveCount(0);
  await expect(
    page.locator('[aria-label="출석 QR 코드"]').locator("svg, canvas, img").first(),
  ).toBeVisible({ timeout: 10_000 });

  await page.waitForLoadState("networkidle");
  await captureWithMockup(page, {
    name: "SCR-404-qr",
    title: "SCR-404 출석 QR 이미지 (URL 페이로드)",
    mockup: "EventDetail",
  });
});

test("/a/{token} 딥링크로 출석한다", async ({ page }) => {
  const { demoRest } = await import("./demo");
  const issued = (await demoRest("rpc/issue_attendance_qr", {
    p_event_id: JOKGU_EVENT,
  })) as { token: string };
  await signIn(page);
  await pickClub(page, "위시티 족구");
  await page.goto(`/a/${encodeURIComponent(issued.token)}`);
  await expect(page.getByText("출석 완료")).toBeVisible({ timeout: 20_000 });
});

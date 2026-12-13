import { expect, test } from "@playwright/test";

import { captureWithMockup } from "./compose";
import { navigateInApp, pickClub, signIn } from "./demo";

// T-072 / SCR-419·420 앨범 목록·상세 (FLOW-10 UI)

test.beforeEach(async ({ page }) => {
  await signIn(page);
  await pickClub(page, "위시티 자이 굿샷");
});

test("SCR-419 앨범 목록이 열린다", async ({ page }) => {
  await navigateInApp(page, "/albums");
  await expect(page.getByRole("heading", { name: "앨범" }).first()).toBeVisible();
  await expect(
    page.getByText(/아직 앨범이 없어요|앨범 만들기|사진/).first(),
  ).toBeVisible();

  await captureWithMockup(page, {
    name: "SCR-419",
    title: "앨범 목록",
    mockup: "Album",
  });
});

test("SCR-420 앨범을 만들고 상세·업로드 CTA를 본다", async ({ page }) => {
  await navigateInApp(page, "/albums");
  await expect(page.getByRole("heading", { name: "앨범" }).first()).toBeVisible();

  const create = page.getByRole("button", { name: "앨범 만들기" }).first();
  await create.click();
  const name = page.getByLabel("앨범 이름");
  await expect(name).toBeVisible();
  await name.fill("E2E 앨범");
  await page.getByRole("button", { name: "앨범 만들기" }).last().click();

  await expect(page.getByText("E2E 앨범").first()).toBeVisible({ timeout: 15_000 });
  await expect(
    page.getByRole("button", { name: /첫 사진 올리기|사진·영상 올리기/ }).first(),
  ).toBeVisible();

  await captureWithMockup(page, {
    name: "SCR-420",
    title: "앨범 상세·업로드",
    mockup: "Album",
  });
});

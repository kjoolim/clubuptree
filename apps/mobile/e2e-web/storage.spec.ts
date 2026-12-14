import { expect, test } from "@playwright/test";

import { captureWithMockup } from "./compose";
import { navigateInApp, pickClub, signIn } from "./demo";

// T-073 / SCR-422 저장 공간 (FLOW-11)

test.beforeEach(async ({ page }) => {
  await signIn(page);
  await pickClub(page, "위시티 자이 굿샷");
});

test("SCR-422 저장 공간 화면이 열린다", async ({ page }) => {
  await navigateInApp(page, "/storage");
  await expect(page.getByRole("heading", { name: "저장 공간" }).first()).toBeVisible({
    timeout: 15_000,
  });
  await expect(
    page.getByText(/클럽 저장 공간|운영진만|사용 중|불러오지/).first(),
  ).toBeVisible();

  await captureWithMockup(page, {
    name: "SCR-422",
    title: "저장 공간",
    mockup: "Album",
  });
});

import { expect, test } from "@playwright/test";

import { captureWithMockup } from "./compose";
import { anonKey, pickClub, signIn } from "./demo";

// T-021c: 참석 응답 아웃박스 (FR-A05, NFR-06, SCR-101)
// 오프라인에서 응답해도 사라지지 않고, 연결되면 보낸다.
// home-next-event 뒤에 두어 이미 참석인 상태에서 응답을 바꾼다.

test.beforeAll(() => {
  if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
});

test("오프라인에서 응답을 남겨 두고, 연결되면 서버에 반영된다", async ({ page, context }) => {
  await signIn(page);
  await pickClub(page, "위시티 자이 굿샷");

  // 이미 참석이거나 아직이면, 불참으로 바꿔 아웃박스 경로를 탄다
  const notGoing = page.getByRole("button", { name: "불참", exact: true });
  await expect(notGoing).toBeVisible();

  await context.setOffline(true);
  // navigator.onLine 반영 후 누른다
  await page.waitForFunction(() => navigator.onLine === false);
  await notGoing.click();
  await expect(page.getByText("연결되면 응답을 보낼게요")).toBeVisible();
  await expect(page.getByRole("button", { name: "불참", exact: true })).toBeVisible();
  await expect(notGoing).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("불참으로 응답했어요")).toBeVisible();

  await captureWithMockup(page, {
    name: "SCR-101-rsvp-queued",
    title: "SCR-101 참석 응답 아웃박스 대기 (T-021c)",
    mockup: "Main",
  });

  await context.setOffline(false);
  await page.waitForFunction(() => navigator.onLine === true);
  // 연결 후 flush·다시 불러오기로 대기 안내가 사라진다
  await expect(page.getByText("연결되면 응답을 보낼게요")).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByText("불참으로 응답했어요")).toBeVisible({ timeout: 15_000 });
  await expect(notGoing).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("link", { name: "화요 스크린 라운드 일정 보기" }).click();
  await page.waitForURL("**/event/**");
  // CLU-163: 이미 응답한 채 들어오면 바는 칩 → 카드·칩 후 펼쳐 XP (home-next-event와 동일)
  await expect(page.getByLabel("참석 여부", { exact: true })).toContainText("불참으로 응답했어요");
  await expect(page.getByRole("button", { name: /내 응답 불참/ })).toBeVisible();
  await page.getByRole("button", { name: /내 응답 불참/ }).click();
  const detailRsvp = page.getByRole("region", { name: "참석 응답" });
  await expect(detailRsvp.getByLabel("불참으로 응답했어요 · +5 XP")).toBeVisible();
});

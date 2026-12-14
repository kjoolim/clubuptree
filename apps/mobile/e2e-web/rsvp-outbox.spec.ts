import { expect, test } from "@playwright/test";

import { captureWithMockup } from "./compose";
import { anonKey, pickClub, signIn } from "./demo";
import {
  clickHomeRsvpAnswer,
  expectRsvpCardChipThenXp,
  expandHomeRsvpChip,
  rsvpAnswerButton,
  rsvpChip,
} from "./rsvpDetail";

// T-021c: 참석 응답 아웃박스 (FR-A05, NFR-06, SCR-101)
// 오프라인에서 응답해도 사라지지 않고, 연결되면 보낸다.
// home-next-event 뒤에 두어 이미 참석인 상태에서 응답을 바꾼다.

test.beforeAll(() => {
  if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
});

test("오프라인에서 응답을 남겨 두고, 연결되면 서버에 반영된다", async ({ page, context }) => {
  await signIn(page);
  await pickClub(page, "위시티 자이 굿샷");

  // 홈 다음 일정 카드가 뜬 뒤 (home-next-event와 동일 앵커)
  await expect(page.getByText("NEXT ROUND")).toBeVisible();
  // CLU-172: 이미 참석이면 홈 칩 → 펼친 뒤 불참 (미응답이면 버튼만)
  await expandHomeRsvpChip(page, "참석");
  const notGoing = rsvpAnswerButton(page, "불참");
  await expect(notGoing).toBeVisible();

  await context.setOffline(true);
  // navigator.onLine 반영 후 누른다
  await page.waitForFunction(() => navigator.onLine === false);
  await clickHomeRsvpAnswer(page, "불참");
  await expect(page.getByText("연결되면 응답을 보낼게요")).toBeVisible();
  await expect(rsvpAnswerButton(page, "불참")).toBeVisible();
  await expect(notGoing).toHaveAttribute("aria-pressed", "true");
  // 상태 문장은 a11y 라벨(XP 포함)로 — 칩·바 문구와 getByText 충돌 방지
  await expect(page.getByLabel("불참으로 응답했어요 · +5 XP")).toBeVisible();

  await captureWithMockup(page, {
    name: "SCR-101-rsvp-queued",
    title: "SCR-101 참석 응답 아웃박스 대기 (T-021c)",
    mockup: "Main",
  });

  await context.setOffline(false);
  await page.waitForFunction(() => navigator.onLine === true);
  // 연결 후 flush 완료·다시 불러오면 대기 안내가 사라지고, 불참 상태·칩으로 접힌다 (#193)
  await expect(page.getByText("연결되면 응답을 보낼게요")).toHaveCount(0, { timeout: 15_000 });
  // 서버 반영 확인(상태 a11y) 뒤에 칩 — flush 경쟁으로 참석으로 돌아가면 여기서 실패
  await expect(page.getByLabel("불참으로 응답했어요 · +5 XP")).toBeVisible({ timeout: 15_000 });
  await expect(rsvpChip(page, "불참")).toBeVisible();
  await expect(rsvpAnswerButton(page, "불참")).toHaveCount(0);

  await page.getByRole("link", { name: "화요 스크린 라운드 일정 보기" }).click();
  await page.waitForURL("**/event/**");
  // CLU-163: 상세는 카드·칩·XP 각각 (home-next-event와 동일)
  await expectRsvpCardChipThenXp(page, "불참");
});

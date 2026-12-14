import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

import { expect, test } from "@playwright/test";

import { anonKey, pickClub, signIn } from "./demo";

// T-021b 완료 기준 (docs/audits/2026-12-10-conformance-audit.md 3.3-5, SCR-101 next_event, FR-A05)
// 홈에서 바로 참석 응답. 데모 사용자(김운영)는 골프 정기 스크린(e…01)에 아직 응답하지 않았다.

const compareDir = join(resolve(__dirname, "../../.."), "artifacts/screens/compare");
const GOLF_REGULAR = "e0000000-0000-4000-8000-000000000001";

test.beforeAll(() => {
  if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
});

test("홈 다음 일정 카드에서 바로 참석 응답하고, 일정 상세에도 반영된다", async ({ page }) => {
  await signIn(page);
  await pickClub(page, "위시티 자이 굿샷");

  // T-211 리프레시: NEXT ROUND + 마감 필 (데모 시드 요일·남은 날은 그날그날 달라요)
  await expect(page.getByText("NEXT ROUND")).toBeVisible();
  await expect(page.getByText(/^마감까지 \d+(일|시간)$/)).toBeVisible();
  const title = page.getByRole("heading", { name: "화요 스크린 라운드" });
  await expect(title).toBeVisible();
  await expect(
    page.getByText(/^\d+월 \d+일 \(화\) 오후 8:00 · 골프존파크 위시티점$/),
  ).toBeVisible();
  await expect(page.getByText(/\/ 12명 참석/)).toBeVisible();

  // 목업 Main 블록 순서: next_event → pinned_notice → ranking_top3
  const going = page.getByRole("button", { name: "참석", exact: true });
  const pinned = page.getByRole("heading", { name: "고정 공지" });
  expect((await title.boundingBox())!.y).toBeLessThan((await going.boundingBox())!.y);
  expect((await going.boundingBox())!.y).toBeLessThan((await pinned.boundingBox())!.y);

  await expect(page.getByText("참석으로 응답했어요")).toHaveCount(0);
  await going.click();
  await expect(page.getByText("참석으로 응답했어요")).toBeVisible();
  // 참석 수는 progressbar 접근성 이름으로 확인 (getByText('9')는 너무 느슨함)
  await expect(page.getByRole("progressbar", { name: "참석 9명, 정원 12명" })).toBeVisible();
  await expect(page.getByText(/\/ 12명 참석/)).toBeVisible();
  await expect(going).toBeEnabled();
  mkdirSync(compareDir, { recursive: true });
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(compareDir, "SCR-101-responded.png") });

  await page.getByRole("link", { name: "화요 스크린 라운드 일정 보기" }).click();
  await page.waitForURL(`**/event/${GOLF_REGULAR}`);
  // 이미 응답한 채 들어오면 바는 칩으로 접힘 → 카드·칩 확인 후 펼쳐 XP까지 (약화 없음)
  await expect(page.getByLabel("참석 여부", { exact: true })).toContainText("참석으로 응답했어요");
  await expect(page.getByRole("button", { name: /내 응답 참석/ })).toBeVisible();
  await page.getByRole("button", { name: /내 응답 참석/ }).click();
  // 홈 NextEventCard도 같은 XP label을 남겨 두므로 상세 응답 바로 한정
  const detailRsvp = page.getByRole("region", { name: "참석 응답" });
  await expect(detailRsvp.getByLabel("참석으로 응답했어요 · +5 XP")).toBeVisible();
  await expect(page.getByRole("progressbar", { name: "참석 9명, 정원 12명" })).toBeVisible();
});

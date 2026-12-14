import { expect, test, type Page } from "@playwright/test";

import { anonKey, demoEmail, navigateInApp, pickClub, signIn } from "./demo";

// 05_API §4 · NFR-05: 참석 인원은 private 채널 event:{id}:rsvp(realtime.messages RLS)로 새로고침 없이 반영된다.
// 다른 회원이 응답하면 열어 둔 일정 상세의 참석 수·진행 바가 바뀐다.

const JOKGU_NEXT = "e0000000-0000-4000-8000-000000000011";
const JOKGU_CLUB = "위시티 족구";

async function goingCount(page: Page) {
  const label = await page
    .getByRole("progressbar", { name: /^참석 \d+명, 정원 \d+명$/ })
    .getAttribute("aria-label");
  return Number(label?.match(/참석 (\d+)명/)?.[1]);
}

test.describe("참석 인원 실시간 (private 채널)", () => {
  test.beforeAll(() => {
    if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
  });

  test("다른 회원이 참석하면 열어 둔 일정 상세의 참석 수가 바로 바뀐다", async ({
    page,
    browser,
  }) => {
    await signIn(page, demoEmail(6));
    await pickClub(page, JOKGU_CLUB);
    await navigateInApp(page, `/event/${JOKGU_NEXT}`);
    await expect(page.getByRole("heading", { name: "목요 정기전" })).toBeVisible();
    const before = await goingCount(page);
    // 구독이 붙을 때까지 기다린다
    await page.waitForTimeout(2000);

    // 서준호(13번)는 이 일정에 '미정'으로 응답해 두었다 → 접이식 바는 칩. 펼친 뒤 참석
    const other = await browser.newContext();
    const otherPage = await other.newPage();
    await signIn(otherPage, demoEmail(13));
    await pickClub(otherPage, JOKGU_CLUB);
    await navigateInApp(otherPage, `/event/${JOKGU_NEXT}`);
    await expect(otherPage.getByRole("heading", { name: "목요 정기전" })).toBeVisible();
    // CLU-163: 이미 응답이면 칩. getByRole로 펼친 뒤 참석 (대기 연장·단언 약화 금지)
    await expect(otherPage.getByRole("button", { name: /내 응답 미정/ })).toBeVisible();
    await otherPage.getByRole("button", { name: /내 응답 미정/ }).click();
    await expect(otherPage.getByRole("button", { name: "참석", exact: true })).toBeVisible();
    // T-021c: 낙관 UI가 문장·진행 바를 먼저 올린다. RPC(rsvp)가 끝난 뒤에만 창을 닫는다.
    const rsvpRpc = otherPage.waitForResponse(
      (res) => res.url().includes("/rest/v1/rpc/rsvp") && res.ok(),
      { timeout: 15_000 },
    );
    await otherPage.getByRole("button", { name: "참석", exact: true }).click();
    await rsvpRpc;
    await other.close();

    await expect(
      page.getByRole("progressbar", { name: new RegExp(`^참석 ${before + 1}명, 정원 \\d+명$`) }),
    ).toBeVisible({ timeout: 10_000 });
  });
});

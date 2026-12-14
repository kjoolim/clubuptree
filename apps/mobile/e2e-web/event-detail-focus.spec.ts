import { expect, test, type Page } from "@playwright/test";

import { anonKey, demoEmail, navigateInApp, pickClub, signIn } from "./demo";

// SCR-102: 편집·조편성 스택에서 돌아오면 일정 상세가 다시 불러와진다.
// Expo Router는 /edit·/groups를 push해도 상세를 마운트 상태로 두므로 useFocusEffect 재조회가 필요하다.
// getByText().first() 금지 (#174): 스택에 남은 hidden 글자를 잡지 않도록 getByRole·heading을 쓴다.

const DECEMBER_TOURNAMENT = "e0000000-0000-4000-8000-000000000003";
const GOLF_CLUB = "위시티 자이 굿샷";

function detailRpc(page: Page) {
  return page.waitForResponse(
    (r) => r.url().includes("/rest/v1/rpc/get_event_detail") && r.ok(),
    { timeout: 15_000 },
  );
}

test.describe("일정 상세 포커스 복귀 갱신 (SCR-102)", () => {
  test.describe.configure({ mode: "serial" });

  test.beforeAll(() => {
    if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
  });

  test("진행자를 지정하고 저장하면 상세에 새 진행자가 보인다", async ({ page }) => {
    await signIn(page);
    await pickClub(page, GOLF_CLUB);
    await navigateInApp(page, `/event/${DECEMBER_TOURNAMENT}`);
    await expect(page.getByRole("heading", { name: /^\d+월 월례회$/ })).toBeVisible();
    await expect(page.getByText(/^진행자 /)).toBeVisible();

    await page.getByRole("button", { name: "일정 수정" }).click();
    await expect(page.getByRole("heading", { name: "일정 수정" })).toBeVisible();

    // 시드(이경기)든 재실행(박총무)이든 박총무만 남긴다. 다른 Chip(장소·마감)은 건드리지 않는다.
    const park = page.getByRole("button", { name: "박총무", exact: true });
    const ike = page.getByRole("button", { name: "이경기", exact: true });
    if ((await ike.getAttribute("aria-pressed")) === "true") await ike.click();
    if ((await park.getAttribute("aria-pressed")) !== "true") await park.click();
    await expect(park).toHaveAttribute("aria-pressed", "true");
    await expect(ike).toHaveAttribute("aria-pressed", "false");

    const reloaded = detailRpc(page);
    await page.getByRole("button", { name: "저장", exact: true }).click();
    await page.waitForURL((url) => url.pathname === `/event/${DECEMBER_TOURNAMENT}`);
    await reloaded;

    await expect(page.getByRole("heading", { name: /^\d+월 월례회$/ })).toBeVisible();
    await expect(page.getByText("진행자 박총무", { exact: true })).toBeVisible();
  });

  // CLU-170 A2: 상세 [진행자 지정] → /facilitators → 저장 → 상세에 이름
  test("진행자 지정 버튼으로 저장하면 뒤로 온 상세에 이름이 보인다", async ({ page }) => {
    const JOKGU_EVENT = "e0000000-0000-4000-8000-000000000012";
    await signIn(page);
    await pickClub(page, "위시티 족구");
    await navigateInApp(page, `/event/${JOKGU_EVENT}`);
    await expect(page.getByRole("heading", { name: "목요 정기전" })).toBeVisible();

    const assign = page.getByRole("button", { name: "진행자 지정" });
    if (await assign.isVisible()) {
      await assign.click();
      await page.waitForURL(`**/event/${JOKGU_EVENT}/facilitators`);
      await expect(page.getByRole("heading", { name: "진행자 지정" })).toBeVisible();
    } else {
      // 재실행으로 이미 진행자가 있으면 전용 화면으로 직접 연다
      await navigateInApp(page, `/event/${JOKGU_EVENT}/facilitators`);
      await expect(page.getByRole("heading", { name: "진행자 지정" })).toBeVisible();
    }

    const host = page.getByRole("button", { name: "정현우", exact: true });
    if ((await host.getAttribute("aria-pressed")) !== "true") await host.click();
    await expect(host).toHaveAttribute("aria-pressed", "true");

    const reloaded = detailRpc(page);
    await page.getByRole("button", { name: "저장", exact: true }).click();
    await page.waitForURL((url) => url.pathname === `/event/${JOKGU_EVENT}`);
    await reloaded;

    await expect(page.getByRole("heading", { name: "목요 정기전" })).toBeVisible();
    await expect(page.getByText("진행자 정현우", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "진행자 지정" })).toHaveCount(0);
  });

  test("조편성 확정 후 뒤로 오면 상세 조편성 카드가 반영된다", async ({ page, browser }) => {
    await signIn(page);
    await pickClub(page, GOLF_CLUB);
    await navigateInApp(page, `/event/${DECEMBER_TOURNAMENT}`);
    await expect(page.getByRole("heading", { name: /^\d+월 월례회$/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "조편성 하기", exact: true })).toBeVisible();

    // 회원 상세를 스택에 열어 둔다. 확정 전이면 내 조 보기가 없고, 확정 후 포커스 복귀로 생긴다.
    const member = await browser.newContext();
    const memberPage = await member.newPage();
    await signIn(memberPage, demoEmail(5));
    await pickClub(memberPage, GOLF_CLUB);
    await navigateInApp(memberPage, `/event/${DECEMBER_TOURNAMENT}`);
    await expect(memberPage.getByRole("heading", { name: /^\d+월 월례회$/ })).toBeVisible();

    await page.getByRole("button", { name: "조편성 하기", exact: true }).click();
    await page.waitForURL(`**/event/${DECEMBER_TOURNAMENT}/groups`);
    await expect(page.getByRole("heading", { name: "골프 조편성" })).toBeVisible();

    const autoTab = page.getByRole("tab", { name: "자동" });
    if (await autoTab.isVisible()) {
      await Promise.all([
        page.waitForResponse((r) => r.url().includes("/functions/v1/groups-balance") && r.ok()),
        autoTab.click(),
      ]);
    }
    await page.getByRole("button", { name: /^(조편성 확정|고친 내용으로 다시 확정)$/ }).click();
    await expect(page.getByText("조편성을 확정했어요")).toBeVisible();

    const reloaded = detailRpc(page);
    await page.getByRole("button", { name: "뒤로" }).click();
    await page.waitForURL((url) => url.pathname === `/event/${DECEMBER_TOURNAMENT}`);
    await reloaded;
    await expect(page.getByRole("heading", { name: /^\d+월 월례회$/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "조편성 하기", exact: true })).toBeVisible();
    await expect(page.getByText("진행자 박총무", { exact: true })).toBeVisible();

    // 회원: QR→뒤로로 포커스만 다시 받아 내 조 보기가 생겨야 한다 (team_sheets realtime 없음)
    await memberPage.getByRole("button", { name: "QR로 출석" }).click();
    await memberPage.waitForURL("**/scan");
    const memberReload = detailRpc(memberPage);
    await memberPage.getByRole("button", { name: "뒤로" }).click();
    await memberPage.waitForURL((url) => url.pathname === `/event/${DECEMBER_TOURNAMENT}`);
    await memberReload;
    await expect(memberPage.getByRole("button", { name: "내 조 보기", exact: true })).toBeVisible();
    await expect(memberPage.getByRole("button", { name: "조편성 하기", exact: true })).toHaveCount(0);
    await member.close();
  });
});

import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { expect, test, type Locator, type Page } from "@playwright/test";

import { anonKey, demoEmail, navigateInApp, pickClub, signIn } from "./demo";

// T-033a 완료 기준 (docs/audits/2026-12-10-conformance-audit.md 3.3-6, SCR-205, FR-B22·B25, 05_API §4)
// 위시티 족구 목요 정기전: 끌어 놓기로 배정 → 다른 운영진 "보는 중"·저장 알림 → 확정 → 팀별 명단 글·이미지 카드.

const compareDir = join(resolve(__dirname, "../../.."), "artifacts/screens/compare");
const JOKGU_NEXT = "e0000000-0000-4000-8000-000000000011";
const JOKGU_CLUB = "위시티 족구";
const UNASSIGNED_MEMBER = "임재석";

async function shot(page: Page, name: string) {
  mkdirSync(compareDir, { recursive: true });
  await page.evaluate(() => {
    for (const el of Array.from(document.querySelectorAll<HTMLElement>("div"))) el.scrollTop = 0;
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(compareDir, name) });
}

/** 회원 칸 왼쪽 손잡이(⠿)를 마우스로 끌어 target 가운데에 놓는다 */
async function dragTile(page: Page, tile: Locator, target: Locator) {
  await tile.scrollIntoViewIfNeeded();
  const from = await tile.boundingBox();
  const to = await target.boundingBox();
  if (!from || !to) throw new Error("drag target not visible");
  const sx = from.x - 8;
  const sy = from.y + from.height / 2;
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  await page.mouse.move(sx + 10, sy + 10, { steps: 3 });
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 });
  await page.mouse.up();
}

async function openTeams(page: Page, email?: string) {
  await signIn(page, email);
  await pickClub(page, JOKGU_CLUB);
  await navigateInApp(page, `/event/${JOKGU_NEXT}/teams`);
  await expect(page.getByRole("heading", { name: "● 1팀" })).toBeVisible();
}

test.describe("족구 편짜기 (T-033a)", () => {
  test.describe.configure({ mode: "serial" });

  test.beforeAll(() => {
    if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
  });

  test("끌어 놓기로 배정하고, 함께 편집 중인 운영진이 보이며, 확정하면 팀별 명단을 공유한다", async ({
    page,
    context,
    browser,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await openTeams(page);
    await expect(
      page.getByText("회원을 끌어 놓거나, 탭한 뒤 팀을 고르세요 · 4인제 · 2팀"),
    ).toBeVisible();
    await expect(page.getByText("아직 안 정한 회원 1명")).toBeVisible();

    // 05_API §4 Presence: 다른 운영진(정현우, 진행자)이 들어오면 상단에 "보는 중"
    const other = await browser.newContext();
    const otherPage = await other.newPage();
    await openTeams(otherPage, demoEmail(5));
    await expect(page.getByText("정현우 보는 중")).toBeVisible();
    await expect(otherPage.getByText("김운영 보는 중")).toBeVisible();

    // 끌어 놓기: 안 정한 회원 → 2팀
    const team2 = page.getByLabel("2팀", { exact: true });
    const tile = page.getByRole("button", { name: new RegExp(`^${UNASSIGNED_MEMBER}, 실력 점수`) });
    await dragTile(page, tile, team2);
    await expect(page.getByText("아직 안 정한 회원 0명")).toBeVisible();
    await expect(
      team2.getByRole("button", { name: new RegExp(`^${UNASSIGNED_MEMBER},`) }),
    ).toBeVisible();
    await expect(page.getByText(/팀 평균 차이 \d+점 · (균형 좋음|조금 기울었어요)/)).toBeVisible();
    await shot(page, "SCR-205-drag.png");

    // 다시 끌어 안 정한 회원으로, 탭 배정(접근성 경로)으로 2팀에 돌려놓는다
    await dragTile(
      page,
      team2.getByRole("button", { name: new RegExp(`^${UNASSIGNED_MEMBER},`) }),
      page.getByText("아직 안 정한 회원 0명"),
    );
    await expect(page.getByText("아직 안 정한 회원 1명")).toBeVisible();
    await tile.click();
    await expect(tile).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: `${UNASSIGNED_MEMBER} 님을 2팀으로` }).click();
    await expect(page.getByText("아직 안 정한 회원 0명")).toBeVisible();

    await page
      .getByRole("button", { name: /^(편성 확정하고 공유|고친 내용으로 다시 확정)$/ })
      .click();
    await expect(page.getByText("편성을 확정했어요")).toBeVisible();
    // 저장 알림(broadcast)을 받은 쪽은 다시 불러온다
    await expect(
      otherPage.getByText("다른 운영진이 편성을 저장해서 다시 불러왔어요"),
    ).toBeVisible();
    await expect(otherPage.getByText("아직 안 정한 회원 0명")).toBeVisible();
    await other.close();
    await expect(page.getByText("정현우 보는 중")).toHaveCount(0);
    await shot(page, "SCR-205-final.png");

    await page.getByRole("button", { name: "글로 공유", exact: true }).click();
    await expect(page.getByText("글을 복사했어요. 단톡방에 붙여 넣으세요")).toBeVisible();
    const text = await page.evaluate(() => navigator.clipboard.readText());
    expect(text).toContain(`[${JOKGU_CLUB}] 목요 정기전 편성`);
    expect(text).toMatch(/● 1팀 \(평균 [\d,]+\)/);
    expect(text).toMatch(/▲ 2팀 \(평균 [\d,]+\)/);
    expect(text).toContain(UNASSIGNED_MEMBER);
    expect(text).toMatch(/팀 평균 차이 \d+점$/);
    writeFileSync(join(compareDir, "SCR-205-share.txt"), `${text}\n`);

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "이미지 저장", exact: true }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^편성-\d{4}-\d{2}-\d{2}\.png$/);
    await download.saveAs(join(compareDir, "SCR-205-card.png"));
    await expect(page.getByText("이미지를 저장했어요. 단톡방에 올려 주세요")).toBeVisible();
  });

  test("회원은 확정된 편성을 보고 공유만 한다", async ({ page }) => {
    await openTeams(page, demoEmail(6));
    await expect(page.getByText("편성을 확정했어요")).toBeVisible();
    await expect(page.getByRole("tab", { name: "자동" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "고친 내용으로 다시 확정" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^강지훈, 실력 점수/ })).toBeDisabled();
    await expect(page.getByRole("button", { name: "글로 공유", exact: true })).toBeVisible();
    await shot(page, "SCR-205-member.png");
  });
});

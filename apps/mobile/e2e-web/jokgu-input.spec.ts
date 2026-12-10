import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

import { expect, test, type Page } from "@playwright/test";

import { anonKey, demoRest, navigateInApp, pickClub, signIn } from "./demo";

// T-034a 완료 기준 (docs/audits/2026-12-10-conformance-audit.md 3.3-2, SCR-202, FR-B20)
// 기록 탭에서 바로 경기 1건을 저장하고, 클럽 규칙을 바꾸면 검증이 바뀐다.

const compareDir = join(resolve(__dirname, "../../.."), "artifacts/screens/compare");
const JOKGU_NEXT = "e0000000-0000-4000-8000-000000000011";
const DEMO_RULES = {
  jokgu_points_per_set: 15,
  jokgu_sets_to_win: 2,
  jokgu_deuce_cap: 17,
};

async function jokguClubId() {
  const clubs = (await demoRest("rpc/list_my_clubs", {})) as { id: string; name: string }[];
  const club = clubs.find((c) => c.name === "위시티 족구");
  if (!club) throw new Error("데모 족구 클럽이 없어요");
  return club.id;
}

async function setRules(patch: Record<string, number | null>) {
  await demoRest("rpc/update_club_settings", { p_club_id: await jokguClubId(), p_patch: patch });
}

async function matchCount() {
  const rows = (await demoRest(`matches?select=id&club_id=eq.${await jokguClubId()}`)) as unknown[];
  return rows.length;
}

async function tap(page: Page, name: string, times = 1) {
  const button = page.getByRole("button", { name, exact: true });
  for (let i = 0; i < times; i += 1) await button.click();
}

async function shot(page: Page, name: string) {
  mkdirSync(compareDir, { recursive: true });
  await page.evaluate(() => {
    for (const el of Array.from(document.querySelectorAll<HTMLElement>("div"))) el.scrollTop = 0;
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(compareDir, name) });
}

test.describe("족구 경기 입력 (T-034a)", () => {
  test.beforeAll(() => {
    if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
  });

  test.afterAll(async () => {
    await setRules(DEMO_RULES);
  });

  test("기록 탭에서 팀을 고르고 경기 1건을 바로 저장한다", async ({ page }) => {
    await signIn(page);
    await pickClub(page, "위시티 족구");
    await navigateInApp(page, "/record");
    await page.getByRole("button", { name: "경기 기록하기" }).first().click();

    // 오늘 편성이 없으면 팀 선택 단계부터 (IMPLEMENTATION_GUIDE §5.6)
    await expect(page.getByText("누가 뛰었나요?")).toBeVisible();
    await expect(page.getByRole("button", { name: "점수 입력하기" })).toBeDisabled();
    await tap(page, "김운영 1팀에 넣기");
    await tap(page, "강지훈 1팀에 넣기");
    await tap(page, "정현우 2팀에 넣기");
    await tap(page, "조성민 2팀에 넣기");
    await expect(page.getByText("1팀 2명 · 2팀 2명")).toBeVisible();
    await shot(page, "SCR-202-teams.png");
    await tap(page, "점수 입력하기");

    await expect(page.getByText("직접 고른 팀이에요 ·")).toBeVisible();
    // 목업과 같은 점수: 15:12, 13:15, 9:15
    await tap(page, "2팀 점수 더하기", 12);
    await tap(page, "1팀 점수 더하기", 15);
    await expect(page.getByText("2세트 · 입력 중")).toBeVisible();
    await tap(page, "1팀 점수 더하기", 13);
    await tap(page, "2팀 점수 더하기", 15);
    await expect(page.getByText("3세트 · 입력 중")).toBeVisible();
    await tap(page, "1팀 점수 더하기", 9);
    await tap(page, "2팀 점수 더하기", 15);
    await expect(page.getByText("운영진이 기록해서 저장하면 바로 확정돼요")).toBeVisible();
    await expect(
      page.getByText("우리 클럽 규칙: 세트 15점 · 3세트 2선승 · 듀스는 17점까지"),
    ).toBeVisible();
    await shot(page, "SCR-202-scored.png");

    const before = await matchCount();
    await tap(page, "2팀 2:1 승리로 저장");
    await page.waitForURL(/\/match\/[0-9a-f-]{36}$/);
    await expect(page.getByText("1세트 15–12")).toBeVisible();
    await expect(page.getByText("3세트 9–15")).toBeVisible();
    expect(await matchCount()).toBe(before + 1);
  });

  test("클럽 규칙을 바꾸면 같은 점수의 저장 가능 여부가 바뀐다", async ({ page }) => {
    await setRules({ jokgu_points_per_set: 21, jokgu_sets_to_win: 1, jokgu_deuce_cap: null });
    await signIn(page);
    await pickClub(page, "위시티 족구");
    await navigateInApp(page, `/match/new/jokgu?eventId=${JOKGU_NEXT}`);

    await expect(page.getByText("목요 정기전 편성에서 불러왔어요 ·")).toBeVisible();
    await expect(
      page.getByText("우리 클럽 규칙: 세트 21점 · 1세트 1선승 · 듀스는 2점 앞설 때까지"),
    ).toBeVisible();
    await tap(page, "1팀 점수 더하기", 15);
    await expect(page.getByText("세트가 아직 끝나지 않았어요")).toBeVisible();
    await expect(page.getByRole("button", { name: "저장", exact: true })).toBeDisabled();
    await tap(page, "1팀 점수 더하기", 6);
    await expect(page.getByRole("button", { name: "1팀 1:0 승리로 저장" })).toBeEnabled();
  });

  test("오프라인에서 저장하면 기기에 두었다가 연결되면 보낸다", async ({ page, context }) => {
    await setRules(DEMO_RULES);
    await signIn(page);
    await pickClub(page, "위시티 족구");
    await navigateInApp(page, "/record");
    await navigateInApp(page, `/match/new/jokgu?eventId=${JOKGU_NEXT}`);
    await expect(page.getByText("목요 정기전 편성에서 불러왔어요 ·")).toBeVisible();
    await tap(page, "1팀 점수 더하기", 30);

    const before = await matchCount();
    await context.setOffline(true);
    await tap(page, "1팀 2:0 승리로 저장");
    await expect(page.getByText("기록을 저장해 뒀어요")).toBeVisible();
    expect(await matchCount()).toBe(before);

    await context.setOffline(false);
    await expect.poll(matchCount, { timeout: 10_000 }).toBe(before + 1);
    await tap(page, "기록으로 돌아가기");
    await page.waitForURL("**/record");
  });
});

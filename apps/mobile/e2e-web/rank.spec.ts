import { expect, test } from "@playwright/test";

import { captureWithMockup } from "./compose";
import { anonKey, navigateInApp, pickClub, signIn } from "./demo";

// SCR-301 랭킹 (FR-014, 목업 Ranking): 데모 데이터는 모두 배치 중이라 순위가 찬 모양은
// 목업과 같은 값으로 get_leaderboard·seasons 응답을 바꿔 확인한다. 내 줄은 데모 사용자(김운영).

type Row = {
  rank: number | null;
  user: { id: string; nickname: string | null };
  value: number;
  games: number;
  provisional: boolean;
  delta_30d: number;
  wins?: number | null;
};

const PEOPLE: [string, number, number, number, number][] = [
  ["박정훈", 1642, 24, 8.1, 18],
  ["이성민", 1618, 22, -3.2, 16],
  ["김도윤", 1597, 19, 15, 13],
  ["최현우", 1561, 25, 0, 15],
  ["", 1532, 21, 12.4, 14],
  ["정태영", 1508, 18, -6.7, 9],
];

function mockupBoard(me: Row["user"]): Row[] {
  const rows = PEOPLE.map(([name, value, games, delta, wins], i): Row => ({
    rank: i + 1,
    user: name
      ? { id: `b0000000-0000-4000-8000-00000000000${i + 1}`, nickname: name }
      : { id: me.id, nickname: me.nickname },
    value,
    games,
    provisional: false,
    delta_30d: delta,
    wins,
  }));
  rows.push({
    rank: null,
    user: { id: "b0000000-0000-4000-8000-000000000009", nickname: "오준서" },
    value: 1500,
    games: 3,
    provisional: true,
    delta_30d: 0,
  });
  return rows;
}

test.describe("랭킹 (SCR-301)", () => {
  test.beforeAll(() => {
    if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
  });

  test("시즌 순위·내 순위 카드·30일 변동, 줄을 누르면 개인 기록", async ({ page }) => {
    await page.route("**/rest/v1/rpc/get_leaderboard", async (route) => {
      const token = route.request().headers().authorization?.split(".")[1] ?? "";
      const me = JSON.parse(Buffer.from(token, "base64url").toString()) as { sub: string };
      await route.fulfill({ json: mockupBoard({ id: me.sub, nickname: "김운영" }) });
    });
    await page.route("**/rest/v1/seasons?*", (route) =>
      route.fulfill({
        json: [
          {
            id: "b0000000-0000-4000-8000-0000000000aa",
            club_id: new URL(route.request().url()).searchParams.get("club_id")?.replace("eq.", ""),
            name: "2026 하반기 시즌",
            starts_on: "2026-07-01",
            ends_on: "2026-12-31",
            closed_at: null,
            final_standings: null,
          },
        ],
      }),
    );

    await signIn(page);
    await pickClub(page, "위시티 족구");
    await navigateInApp(page, "/rank");

    const myCard = page.getByRole("button", { name: /^내 순위, 5위 · 1,532/ });
    await expect(myCard).toBeVisible({ timeout: 15_000 });
    await expect(myCard).toContainText("▲ 12.4 최근 30일 · 21경기 14승");
    await expect(page.getByRole("tab", { name: "2026 하반기 시즌", selected: true })).toBeVisible();
    await expect(
      page.getByRole("button", { name: "1위, 박정훈, 24경기 · 18승, 1,642, ▲ 8.1" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: /^5위, 나 \(김운영\)/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "오준서, 배치 중 · 3/10경기" })).toBeVisible();
    await page.waitForTimeout(400);
    await captureWithMockup(page, {
      name: "SCR-301-ranked",
      title: "SCR-301 랭킹 · 시즌 순위가 찬 모양 (응답을 목업 값으로 대체)",
      mockup: "Ranking",
    });

    await page.getByRole("button", { name: /^2위, 이성민/ }).click();
    await page.waitForURL("**/rank/member/b0000000-0000-4000-8000-000000000002");
  });
});

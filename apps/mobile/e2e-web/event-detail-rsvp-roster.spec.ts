import { expect, test } from "@playwright/test";

import { anonKey, demoRest, navigateInApp, pickClub, signIn, supabaseUrl } from "./demo";

// CLU-210: 일정 상세 참석 현황에서 미응답(명부 포함)을 참석으로 바꾸면 조편성 후보에 나타남

const CLUB_NAME = `참석현황클럽-${Date.now()}`;
const ROSTER_NAME = "참석명부권";
const EVENT_TITLE = "미응답 조편성";

async function demoEdge(path: string, body: unknown) {
  const sessionRes = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: anonKey, "Content-Type": "application/json" },
    body: JSON.stringify({ email: "demo@clubuptree.test", password: "demo-pass-1234" }),
  });
  if (!sessionRes.ok) throw new Error(`demo login failed: ${sessionRes.status}`);
  const session = (await sessionRes.json()) as { access_token: string };
  const res = await fetch(`${supabaseUrl}/functions/v1/${path}`, {
    method: "POST",
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${session.access_token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${path} failed: ${res.status} ${await res.text()}`);
  return res.json() as Promise<unknown>;
}

test.beforeAll(() => {
  if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
});

test.describe("일정 상세 참석 현황 (CLU-210)", () => {
  test("미응답 명부 회원을 참석으로 바꾸면 조편성 후보에 나온다", async ({ page }) => {
    const clubId = (await demoRest("rpc/create_club", {
      p_name: CLUB_NAME,
      p_sport: "golf",
      p_region: "경기",
      p_country: "KR",
      p_template: "event_first",
      p_setup: { operation_mode: "roster" },
    })) as string;

    await demoEdge("roster-add", {
      club_id: clubId,
      members: [{ display_name: ROSTER_NAME }],
    });

    const eventId = (await demoRest("rpc/upsert_event", {
      p_event: {
        club_id: clubId,
        title: EVENT_TITLE,
        kind: "regular",
        starts_at: new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString(),
        round_kind: "screen",
        course_name: "골프존 테스트",
      },
    })) as string;

    await signIn(page);
    await pickClub(page, CLUB_NAME);
    await navigateInApp(page, `/event/${eventId}`);

    await expect(page.getByRole("heading", { name: "일정", exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole("button", { name: "뒤로" })).toBeVisible();
    await expect(page.getByLabel("참석 현황", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "참석 현황", exact: true })).toBeVisible();

    const summary = page.getByLabel("참석 현황", { exact: true }).getByText(/전체 \d+명/);
    await expect(summary).toBeVisible();
    const summaryText = (await summary.textContent()) ?? "";
    const nums = [...summaryText.matchAll(/(\d+)/g)].map((m) => Number(m[1]));
    expect(nums.length).toBeGreaterThanOrEqual(6);
    const total = nums[nums.length - 1]!;
    expect(nums.slice(0, 5).reduce((a, b) => a + b, 0)).toBe(total);

    await page.getByRole("button", { name: "미응답", exact: true }).click();
    const segment = page.getByRole("tablist", {
      name: `${ROSTER_NAME}, 앱 미가입 참석·불참·미정`,
    });
    await expect(segment).toBeVisible();
    await expect(page.getByText("앱 미가입", { exact: true })).toBeVisible();
    await segment.getByRole("tab", { name: "참석", exact: true }).click();
    await expect(
      page
        .getByRole("tablist", { name: `${ROSTER_NAME}, 앱 미가입 참석·불참·미정` })
        .getByRole("tab", { name: "참석", exact: true }),
    ).toHaveAttribute("aria-selected", "true", { timeout: 15_000 });

    await navigateInApp(page, `/event/${eventId}/groups`);
    await expect(page.getByRole("heading", { name: "골프 조편성", exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole("button", { name: `${ROSTER_NAME}, 앱 미가입` })).toBeVisible({
      timeout: 15_000,
    });
  });
});

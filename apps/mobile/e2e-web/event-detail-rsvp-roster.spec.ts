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
    const rosterHeading = page.getByRole("heading", { name: /^회원별 참석 \(전체 \d+명\)$/ });
    await expect(rosterHeading).toBeVisible();
    await expect(page.getByRole("heading", { name: "참석 현황", exact: true })).toHaveCount(0);
    const rosterTitle = (await rosterHeading.textContent()) ?? "";
    const roster = page.getByLabel(rosterTitle, { exact: true });
    await expect(roster).toBeVisible();

    const summary = roster.getByText(/클럽 활성 회원 \d+명/);
    await expect(summary).toBeVisible();
    const summaryText = (await summary.textContent()) ?? "";
    const nums = [...summaryText.matchAll(/(\d+)/g)].map((m) => Number(m[1]));
    expect(nums.length).toBeGreaterThanOrEqual(6);
    const total = nums[nums.length - 1]!;
    expect(nums.slice(0, 5).reduce((a, b) => a + b, 0)).toBe(total);
    expect(rosterTitle).toBe(`회원별 참석 (전체 ${total}명)`);
    await roster.getByRole("button", { name: "미응답", exact: true }).click();
    const segment = roster.getByRole("tablist", {
      name: `${ROSTER_NAME}, 앱 미가입 참석·불참·미정`,
    });
    await expect(segment).toBeVisible();
    await expect(roster.getByText("앱 미가입", { exact: true })).toBeVisible();
    const goingTab = segment.getByRole("tab", { name: "참석", exact: true });
    await expect(goingTab).toBeEnabled();
    const saved = page.waitForResponse(
      (res) => res.url().includes("/rest/v1/rpc/set_member_rsvp") && res.ok(),
      { timeout: 15_000 },
    );
    await goingTab.click();
    await saved;
    // 미응답 필터는 참석으로 바뀐 줄을 숨긴다. 전체로 돌아가 참석 선택을 확인한다
    await roster.getByRole("button", { name: "전체", exact: true }).click();
    await expect(
      roster
        .getByRole("tablist", { name: `${ROSTER_NAME}, 앱 미가입 참석·불참·미정` })
        .getByRole("tab", { name: "참석", exact: true }),
    ).toHaveAttribute("aria-selected", "true", { timeout: 15_000 });
    await expect(roster.getByText("앱 미가입", { exact: true })).toBeVisible();

    await navigateInApp(page, `/event/${eventId}/groups`);
    await expect(page.getByRole("heading", { name: "골프 조편성", exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole("button", { name: `${ROSTER_NAME}, 앱 미가입` })).toBeVisible({
      timeout: 15_000,
    });
  });
});

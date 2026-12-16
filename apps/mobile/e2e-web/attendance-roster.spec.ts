import { expect, test } from "@playwright/test";

import { captureWithMockup } from "./compose";
import { anonKey, demoRest, navigateInApp, pickClub, signIn, supabaseUrl } from "./demo";

// FR-A21 / SCR-404: 명부 회원도 출석·조편성 대상. 명부 7명 → 출석 → 골프 조편성 2조
// 데모 클럽(위시티 자이 굿샷) 명부 수를 건드리지 않도록 전용 클럽을 만든다.

const CLUB_NAME = `출석명부클럽-${Date.now()}`;
const ROSTER_NAMES = [
  "출석명부1",
  "출석명부2",
  "출석명부3",
  "출석명부4",
  "출석명부5",
  "출석명부6",
  "출석명부7",
];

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

test.describe("출석 명부·조편성 (FR-A21)", () => {
  test.describe.configure({ mode: "serial" });

  test("명단에 명부 회원이 보이고 출석 확정 후 조편성 2조에 반영된다", async ({ page }) => {
    const clubId = (await demoRest("rpc/create_club", {
      p_name: CLUB_NAME,
      p_sport: "golf",
      p_region: "경기",
      p_country: "KR",
      p_template: "event_first",
      p_setup: { operation_mode: "roster" },
    })) as string;

    const created = (await demoEdge("roster-add", {
      club_id: clubId,
      members: ROSTER_NAMES.map((display_name) => ({ display_name })),
    })) as { user_id: string }[];
    expect(created.length).toBe(7);

    const roster = (await demoRest("rpc/list_roster_members", { p_club_id: clubId })) as {
      user_id: string;
      name: string;
    }[];
    expect(roster.length).toBe(7);

    const eventId = (await demoRest("rpc/upsert_event", {
      p_event: {
        club_id: clubId,
        title: "명부 출석 조편성",
        kind: "regular",
        starts_at: new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString(),
        round_kind: "screen",
        course_name: "골프존 테스트",
      },
    })) as string;

    await signIn(page);
    await pickClub(page, CLUB_NAME);
    await navigateInApp(page, `/event/${eventId}/attendance`);

    await expect(page.getByRole("heading", { name: "출석 체크" })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("명부 출석 조편성")).toBeVisible();

    // 명부 배지·이름 표시 (참석 응답 없어도 목록에 있음)
    // getByLabel('명부')는 숨은 클럽 메뉴 aria-label과 겹치므로 행 a11y·exact 텍스트로 본다
    for (const row of roster) {
      await expect(page.getByText(row.name, { exact: true })).toBeVisible();
      await expect(page.getByLabel(`${row.name}, 앱 미가입`)).toBeVisible();
    }
    await expect(page.getByText("앱 미가입", { exact: true })).toHaveCount(roster.length);

    await page.waitForLoadState("networkidle");
    await captureWithMockup(page, {
      name: "SCR-404",
      title: "SCR-404 출석 명단 · 명부 포함 (FR-A21)",
      mockup: "EventDetail",
    });

    // 전원 끄고 명부 7명만 켠 뒤 확정 (운영자 본인도 목록에 있을 수 있음)
    const switches = page.getByRole("switch");
    const count = await switches.count();
    for (let i = 0; i < count; i++) {
      const sw = switches.nth(i);
      if ((await sw.getAttribute("aria-checked")) === "true") {
        await sw.click();
      }
    }
    for (const row of roster) {
      await page.getByRole("switch", { name: `${row.name} 출석` }).click();
    }
    await page.getByRole("button", { name: "출석 확정" }).click();
    await expect(page.getByText(/출석 7명/)).toBeVisible({ timeout: 15_000 });

    await navigateInApp(page, `/event/${eventId}/groups`);
    await expect(page.getByText("출석 7명")).toBeVisible({ timeout: 15_000 });
    // 조 수 표시·조 카드가 둘 다 aria-label "n조"라 strict mode에 first() 사용
    await expect(page.getByLabel("2조", { exact: true }).first()).toBeVisible({ timeout: 10_000 });

    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/functions/v1/groups-balance") && r.ok()),
      page.getByRole("tab", { name: "자동" }).click(),
    ]);

    await expect(page.getByText("미배정 0명")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByLabel("1조", { exact: true }).first()).toBeVisible();
    await expect(page.getByLabel("2조", { exact: true }).first()).toBeVisible();
  });
});

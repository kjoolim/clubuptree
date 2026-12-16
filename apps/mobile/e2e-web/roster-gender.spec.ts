import { expect, test } from "@playwright/test";

import { anonKey, demoRest, navigateInApp, pickClub, signIn, supabaseUrl } from "./demo";

// 운영자 성별 입력 → 명부 '남' → 조편성 미입력 수 감소 (FR-A21, SCR-431·206)

const CLUB_NAME = `성별명부클럽-${Date.now()}`;
const MEMBER_A = "성별미입력갑";
const MEMBER_B = "성별미입력을";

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

test.describe("명부 성별 입력 · 조편성 힌트", () => {
  test.describe.configure({ mode: "serial" });

  test("운영자가 성별을 넣으면 명부에 남이 보이고 조편성 미입력 수가 줄어든다", async ({
    page,
  }) => {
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
      members: [{ display_name: MEMBER_A }, { display_name: MEMBER_B }],
    })) as { user_id: string }[];
    expect(created.length).toBe(2);

    const eventId = (await demoRest("rpc/upsert_event", {
      p_event: {
        club_id: clubId,
        title: "성별 조편성 점검",
        kind: "regular",
        starts_at: new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString(),
        round_kind: "screen",
        course_name: "성별 테스트 CC",
      },
    })) as string;

    await signIn(page);
    await pickClub(page, CLUB_NAME);

    await navigateInApp(page, `/event/${eventId}/attendance`);
    await expect(page.getByRole("heading", { name: "출석 체크" })).toBeVisible({ timeout: 15_000 });
    const switches = page.getByRole("switch");
    const switchCount = await switches.count();
    for (let i = 0; i < switchCount; i++) {
      const sw = switches.nth(i);
      if ((await sw.getAttribute("aria-checked")) === "true") {
        await sw.click();
      }
    }
    await page.getByRole("switch", { name: `${MEMBER_A} 출석` }).click();
    await page.getByRole("switch", { name: `${MEMBER_B} 출석` }).click();
    await page.getByRole("button", { name: "출석 확정" }).click();
    await expect(page.getByText(/출석 2명/)).toBeVisible({ timeout: 15_000 });

    await navigateInApp(page, `/event/${eventId}/groups`);
    await expect(page.getByRole("heading", { name: "골프 조편성" })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole("button", { name: "성별 미입력 2명" })).toBeVisible();

    await page.getByRole("button", { name: "성별 미입력 2명" }).click();
    await page.waitForURL("**/club/roster**");
    await expect(page.getByRole("button", { name: "성별 미입력만 보기" })).toBeVisible();
    // 소유자(앱 가입) + 명부 2명 = 전체 3. 성별 미입력 필터 기본 on → 소유자 포함 3명
    await expect(
      page.getByRole("heading", { name: /전체 3 · 앱 가입 1 · 미가입 2/ }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: /회원 3명/ })).toBeVisible();

    await page.getByRole("button", { name: `${MEMBER_A} 성별·연도 수정` }).click();
    const sheet = page.getByLabel(`${MEMBER_A} 개인 정보`);
    await expect(sheet.getByRole("heading", { name: `${MEMBER_A} 개인 정보` })).toBeVisible();
    await sheet.getByRole("tab", { name: "남", exact: true }).click();
    await sheet.getByRole("button", { name: "저장", exact: true }).click();
    await expect(page.getByText("개인 정보를 저장했어요")).toBeVisible();
    // 필터 켜진 채면 저장한 회원은 목록에서 빠짐 → 미입력 2명(소유자·MEMBER_B)
    await expect(page.getByRole("heading", { name: /회원 2명/ })).toBeVisible();
    await page.getByRole("button", { name: "성별 미입력만 보기" }).click();
    await expect(page.getByRole("heading", { name: /회원 3명/ })).toBeVisible();
    await expect(page.getByLabel(`회원 ${MEMBER_A}`).getByText("남", { exact: true })).toBeVisible();

    await navigateInApp(page, `/event/${eventId}/groups`);
    await expect(page.getByRole("heading", { name: "골프 조편성" })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole("button", { name: "성별 미입력 1명" })).toBeVisible();
    await expect(page.getByRole("button", { name: "성별 미입력 2명" })).toHaveCount(0);
  });
});

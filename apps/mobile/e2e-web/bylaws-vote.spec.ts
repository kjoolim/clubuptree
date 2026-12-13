import { expect, test } from "@playwright/test";

import { captureWithMockup } from "./compose";
import { anonKey, demoEmail, navigateInApp, pickClub, signIn, supabaseUrl } from "./demo";

/**
 * T-065 · FLOW-09 · SCR-418 · SCR-008
 * 운영진이 개정 투표를 열고, 회원이 찬반·동의를 하며, 가입 시 회칙 동의로 이어진다.
 */

const DEMO_PASSWORD = "demo-pass-1234";

type AuthSession = { access_token: string; userId: string };

async function login(email: string): Promise<AuthSession> {
  const res = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: anonKey, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: DEMO_PASSWORD }),
  });
  if (!res.ok) throw new Error(`login ${email}: ${res.status} ${await res.text()}`);
  const json = (await res.json()) as { access_token: string; user?: { id?: string } };
  let userId = json.user?.id;
  if (!userId) {
    const part = String(json.access_token).split(".")[1];
    if (!part) throw new Error(`no uid for ${email}`);
    userId = (JSON.parse(Buffer.from(part, "base64url").toString("utf8")) as { sub: string }).sub;
  }
  return { access_token: json.access_token, userId };
}

async function rpcAs(
  session: AuthSession,
  fn: string,
  body: Record<string, unknown>,
): Promise<unknown> {
  const res = await fetch(`${supabaseUrl}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${session.access_token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`rpc ${fn}: ${res.status} ${await res.text()}`);
  const text = await res.text();
  if (!text) return null;
  return JSON.parse(text) as unknown;
}

test.beforeAll(() => {
  if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
});

test("FLOW-09 회칙 투표·동의·가입 시 회칙 동의 (T-065)", async ({ page }) => {
  const stamp = Date.now() % 100000;
  const clubName = `E2E회칙 ${stamp}`;
  const owner = await login(demoEmail(1));
  const member = await login(demoEmail(5));
  const joiner = await login(demoEmail(6));

  const clubId = (await rpcAs(owner, "create_club", {
    p_name: clubName,
    p_sport: "golf",
    p_region: null,
    p_country: "KR",
    p_template: "event_first",
    p_setup: null,
  })) as string;

  const v1 = (await rpcAs(owner, "save_bylaw_draft", {
    p_club_id: clubId,
    p_articles: [
      { chapter: "제1장 총칙", ord: 1, number: "제1조", title: "목적", body: "친목을 도모한다" },
    ],
    p_reason: "첫 회칙",
  })) as string;
  await rpcAs(owner, "activate_bylaw", { p_version_id: v1 });

  const inviteJoin = (await rpcAs(owner, "create_invite", {
    p_club_id: clubId,
    p_expires_at: null,
    p_max_uses: 10,
  })) as { code: string };
  await rpcAs(member, "accept_invite", {
    p_code: inviteJoin.code,
    p_display_name: null,
    p_bylaw_version_id: null,
  });

  const v2 = (await rpcAs(owner, "save_bylaw_draft", {
    p_club_id: clubId,
    p_articles: [
      { chapter: "제1장 총칙", ord: 1, number: "제1조", title: "목적", body: "친목과 건강" },
    ],
    p_reason: "개정안",
  })) as string;
  const closesAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const voteId = (await rpcAs(owner, "open_bylaw_vote", {
    p_version_id: v2,
    p_closes_at: closesAt,
    p_pass_ratio: 0.5,
    p_quorum_ratio: 0,
  })) as string;

  await signIn(page);
  await pickClub(page, clubName);

  await navigateInApp(page, "/club/settings");
  await expect(page.getByRole("button", { name: /^가입 시 회칙 동의/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "회칙 개정 투표" })).toBeVisible();
  await expect(page.getByRole("button", { name: "회칙 동의 현황" })).toBeVisible();

  await navigateInApp(page, "/bylaws/vote/new");
  await expect(page.getByRole("heading", { name: "회칙 투표 열기" })).toBeVisible();
  await expect(page.getByText("이미 열린 투표가 있어요")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await captureWithMockup(page, {
    name: "SCR-418-open",
    title: "SCR-418 회칙 투표 열기 (T-065)",
    mockup: "ClubSettings",
  });

  await navigateInApp(page, `/bylaws/vote/${voteId}`);
  await expect(page.getByRole("heading", { name: "회칙 개정 투표" })).toBeVisible();
  await expect(page.getByText("친목과 건강")).toBeVisible();
  await page.getByRole("button", { name: "찬성" }).click();
  await expect(page.getByText(/찬성으로 골랐어요/)).toBeVisible({ timeout: 15_000 });
  await page.waitForLoadState("networkidle");
  await captureWithMockup(page, {
    name: "SCR-418",
    title: "SCR-418 회칙 개정 투표 (T-065)",
    mockup: "ClubSettings",
  });

  await navigateInApp(page, "/bylaws/consent");
  await expect(page.getByRole("heading", { name: "회칙 동의" })).toBeVisible();
  await expect(page.getByText("친목을 도모한다")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await captureWithMockup(page, {
    name: "SCR-418-consent",
    title: "SCR-418 회칙 동의 (T-065)",
    mockup: "ClubSettings",
  });

  await rpcAs(owner, "update_club_settings", {
    p_club_id: clubId,
    p_patch: { require_bylaw_consent: true },
  });
  const inviteBylaw = (await rpcAs(owner, "create_invite", {
    p_club_id: clubId,
    p_expires_at: null,
    p_max_uses: 4,
  })) as { code: string };

  await signIn(page, demoEmail(6));
  await page.goto(`/invite/${inviteBylaw.code}/join`);
  await expect(page.getByRole("button", { name: "다음, 회칙 보기" })).toBeVisible({
    timeout: 15_000,
  });
  await page.getByRole("button", { name: "다음, 회칙 보기" }).click();
  await expect(page.getByRole("heading", { name: "회칙 동의" })).toBeVisible();
  await expect(page.getByText("친목을 도모한다")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await captureWithMockup(page, {
    name: "SCR-008",
    title: "SCR-008 가입 시 회칙 동의 (T-065)",
    mockup: "Invite",
  });
  await page.getByRole("button", { name: "동의하고 가입" }).click();
  await page.waitForURL("**/home", { timeout: 15_000 });
  expect(joiner.userId).toBeTruthy();
});

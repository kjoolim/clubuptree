import { expect, test } from "@playwright/test";

import {
  anonKey,
  demoEmail,
  demoRest,
  navigateInApp,
  pickClub,
  signIn,
  supabaseUrl,
} from "./demo";

// T-064: SCR-415~417 회칙 보기·편집·이력 — 실제 RPC(save_bylaw_draft·activate_bylaw·get_club_bylaw)
// 초안 저장 후 일반 회원은 초안을 못 보고, 시행 뒤에만 본문을 본다.

const GOLF_CLUB = "위시티 자이 굿샷";

test.describe.configure({ mode: "serial" });

test.beforeAll(() => {
  if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
});

async function golfClubId() {
  const clubs = (await demoRest("rpc/list_my_clubs", {})) as { id: string; name: string }[];
  const club = clubs.find((c) => c.name === GOLF_CLUB);
  if (!club) throw new Error("데모 골프 클럽을 찾지 못했어요");
  return club.id;
}

async function rpcAsMember(fn: string, body: Record<string, unknown>) {
  const res = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: anonKey, "Content-Type": "application/json" },
    body: JSON.stringify({ email: demoEmail(5), password: "demo-pass-1234" }),
  });
  if (!res.ok) throw new Error(`member login failed: ${res.status}`);
  const session = (await res.json()) as { access_token: string };
  return fetch(`${supabaseUrl}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${session.access_token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

test("SCR-416 운영진이 초안을 저장하면 회원은 초안을 못 본다", async ({ page }) => {
  const clubId = await golfClubId();

  await signIn(page);
  await pickClub(page, GOLF_CLUB);
  await navigateInApp(page, "/bylaws/edit");
  await expect(page.getByRole("heading", { name: "회칙 편집", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "표준 템플릿 불러오기" }).click();
  await expect(page.getByLabel("제목").first()).toHaveValue("목적");
  await page.getByLabel("개정 사유").fill("E2E 첫 회칙");
  await page.getByRole("button", { name: "초안 저장" }).click();
  await expect(page.getByText("초안을 저장했어요")).toBeVisible();

  const versions = (await demoRest("rpc/list_bylaw_versions", { p_club_id: clubId })) as {
    id: string;
    status: string;
    version_no: number;
  }[];
  const draft = versions.find((v) => v.status === "draft");
  expect(draft, "운영진 목록에 초안이 있어야 해요").toBeTruthy();

  const memberGet = await rpcAsMember("get_club_bylaw", {
    p_club_id: clubId,
    p_version_id: draft!.id,
  });
  expect(memberGet.ok).toBeFalsy();
  expect(await memberGet.text()).toMatch(/FORBIDDEN/);

  const memberList = (await demoRest("rpc/list_bylaw_versions", { p_club_id: clubId }, demoEmail(5))) as {
    status: string;
  }[];
  expect(memberList.filter((v) => v.status === "draft")).toHaveLength(0);

  await signIn(page, demoEmail(5));
  await pickClub(page, GOLF_CLUB);
  await navigateInApp(page, "/bylaws");
  await expect(page.getByRole("heading", { name: "회칙", exact: true }).first()).toBeVisible();
  await expect(page.getByText("아직 회칙이 없어요")).toBeVisible();
  await expect(page.getByRole("heading", { name: "제1조 목적" })).toHaveCount(0);

  await navigateInApp(page, "/bylaws/history");
  await expect(page.getByRole("heading", { name: "회칙 이력", exact: true })).toBeVisible();
  await expect(page.getByText("아직 이력이 없어요")).toBeVisible();

  await navigateInApp(page, "/bylaws/edit");
  await expect(page.getByText("운영진만 회칙을 고칠 수 있어요")).toBeVisible();
});

test("SCR-415·417 시행하면 회원이 본문과 이력을 본다", async ({ page }) => {
  const clubId = await golfClubId();
  const versions = (await demoRest("rpc/list_bylaw_versions", { p_club_id: clubId })) as {
    id: string;
    status: string;
  }[];
  const draft = versions.find((v) => v.status === "draft");
  expect(draft).toBeTruthy();
  await demoRest("rpc/activate_bylaw", { p_version_id: draft!.id });

  const active = (await demoRest("rpc/get_club_bylaw", {
    p_club_id: clubId,
    p_version_id: null,
  })) as { version: { status: string }; articles: { title: string }[] };
  expect(active.version.status).toBe("active");
  expect(active.articles[0]?.title).toBe("목적");

  await signIn(page, demoEmail(5));
  await pickClub(page, GOLF_CLUB);
  await navigateInApp(page, "/bylaws");
  await expect(page.getByRole("heading", { name: "제1조 목적" })).toBeVisible();
  await expect(page.getByLabel("회칙 검색")).toBeVisible();
  await expect(page.getByRole("button", { name: "이 조항 공유" }).first()).toBeVisible();
  await expect(page.getByText("1판")).toBeVisible();

  await page.getByRole("button", { name: "개정 이력" }).click();
  await page.waitForURL("**/bylaws/history");
  await expect(page.getByRole("button", { name: /1판 보기/ })).toBeVisible();
  await expect(page.getByText("시행 중")).toBeVisible();
});

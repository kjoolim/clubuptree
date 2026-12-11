import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

import { expect, test } from "@playwright/test";

import { anonKey, demoRest, navigateInApp, pickClub, signIn, supabaseUrl } from "./demo";

// T-010d 이메일로 한 계정 (FR-A34, 03 §5.1a, 08 TC-AUTH-07·09·10, SCR-012b·502)
// 데모 사용자는 이메일 인증번호 계정 하나다. 빌드는 EXPO_PUBLIC_AUTH_PROVIDERS 기본값(kakao,email).

const outDir = join(resolve(__dirname, "../../.."), "artifacts/screens");
const DEMO_EMAIL = "demo@clubuptree.test";

test.beforeAll(() => {
  if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
});

async function demoToken() {
  const res = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: anonKey, "Content-Type": "application/json" },
    body: JSON.stringify({ email: DEMO_EMAIL, password: "demo-pass-1234" }),
  });
  expect(res.ok).toBe(true);
  return String(((await res.json()) as { access_token: string }).access_token);
}

test("TC-AUTH-10 설정 안 된 Google은 로그인 화면에 버튼이 없다", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("button", { name: "카카오로 시작하기" })).toBeVisible();
  await expect(page.getByRole("button", { name: "인증번호 받기" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Google 계정으로 계속하기" })).toHaveCount(0);
});

test("내 정보 '로그인 방법'에 대표 이메일·이메일 인증번호·카카오 연결하기가 보인다", async ({ page }) => {
  await signIn(page);
  await pickClub(page, "위시티 자이 굿샷");
  await navigateInApp(page, "/me");

  const section = page.getByRole("heading", { name: `로그인 방법 · ${DEMO_EMAIL}` });
  await expect(section).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("이메일 인증번호")).toBeVisible();
  await expect(page.getByText("사용 가능")).toBeVisible();
  await expect(page.getByRole("button", { name: "카카오 연결하기" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Google 연결하기" })).toHaveCount(0);
  await expect(page.getByText(/계정 확인·중복 가입 방지·계정 복구에만/)).toBeVisible();

  await section.scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  mkdirSync(outDir, { recursive: true });
  await page.screenshot({ path: join(outDir, "SCR-502-login-methods.png") });
});

test("TC-AUTH-07 마지막 로그인 방법은 서버가 해제를 거부한다", async () => {
  const token = await demoToken();
  const headers = { apikey: anonKey, Authorization: `Bearer ${token}` };
  const user = (await (await fetch(`${supabaseUrl}/auth/v1/user`, { headers })).json()) as {
    identities: { identity_id: string }[];
  };
  expect(user.identities).toHaveLength(1);

  const res = await fetch(
    `${supabaseUrl}/auth/v1/user/identities/${user.identities[0]!.identity_id}`,
    { method: "DELETE", headers },
  );
  expect(res.ok).toBe(false);
  const body = (await res.json()) as { error_code?: string };
  expect(body.error_code).toBe("single_identity_not_deletable");
});

test("TC-AUTH-09 운영진 회원 목록·RPC에 이메일이 없다", async ({ page }) => {
  const clubs = (await demoRest("rpc/list_my_clubs", {})) as { id: string }[];
  expect(clubs.length).toBeGreaterThan(0);
  for (const club of clubs) {
    const members = await demoRest("rpc/list_club_members", { p_club_id: club.id });
    expect(JSON.stringify(members)).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/);
  }
  const status = (await demoRest("rpc/account_status", {})) as { email: string };
  expect(status.email).toBe(DEMO_EMAIL);

  await signIn(page);
  await pickClub(page, "위시티 자이 굿샷");
  await navigateInApp(page, "/club/members");
  await expect(page.getByRole("heading", { name: "회원" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(await page.locator("body").innerText()).not.toMatch(/@clubuptree\.test/);
});

test("SCR-012b 이미 가입된 이메일: 이메일 계정이면 그 이메일로 로그인하러 간다", async ({ page }) => {
  await page.goto("/login");
  await page.evaluate(
    (value) =>
      new Promise<void>((done, fail) => {
        const open = indexedDB.open("clubuptree");
        open.onupgradeneeded = () => open.result.createObjectStore("kv");
        open.onerror = () => fail(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction("kv", "readwrite");
          tx.objectStore("kv").put(value, "clubuptree:accountLink");
          tx.oncomplete = () => done();
          tx.onerror = () => fail(tx.error);
        };
      }),
    JSON.stringify({
      provider: "kakao",
      email: "minjun@example.com",
      providers: ["email"],
      stage: "confirm",
      createdAt: Date.now(),
    }),
  );
  await page.goto("/account-link");

  await expect(page.getByRole("heading", { name: "이미 가입된 이메일이에요" })).toBeVisible();
  await expect(page.getByText("minjun@example.com")).toBeVisible();
  await expect(page.getByText("연결하면")).toBeVisible();
  await page.waitForTimeout(400);
  mkdirSync(outDir, { recursive: true });
  await page.screenshot({ path: join(outDir, "SCR-012b.png") });

  await page.getByRole("button", { name: "이메일 인증번호로 로그인해서 연결" }).click();
  await page.waitForURL("**/login**");
  await expect(page.getByLabel("email@example.com")).toHaveValue("minjun@example.com");
});

import type { Page } from "@playwright/test";

// 데모 데이터(supabase/seed/demo.sql) 로그인·이동 헬퍼. scripts/screens.sh가 환경 변수를 넘긴다.

export const supabaseUrl = process.env.SUPABASE_URL ?? "http://127.0.0.1:54321";
export const anonKey = process.env.SUPABASE_ANON_KEY ?? "";

const DEMO = { email: "demo@clubuptree.test", password: "demo-pass-1234" };

async function demoSession() {
  const res = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: anonKey, "Content-Type": "application/json" },
    body: JSON.stringify(DEMO),
  });
  if (!res.ok) throw new Error(`demo login failed: ${res.status} ${await res.text()}`);
  return (await res.json()) as Record<string, unknown>;
}

/** 데모 사용자(김운영, 두 클럽 운영자)로 REST·RPC를 직접 부를 때 */
export async function demoRest(path: string, body?: unknown) {
  const session = await demoSession();
  const res = await fetch(`${supabaseUrl}/rest/v1/${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${String(session.access_token)}`,
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${path} failed: ${res.status} ${await res.text()}`);
  return res.json() as Promise<unknown>;
}

export async function signIn(page: Page) {
  const session = await demoSession();
  const storageKey = `sb-${new URL(supabaseUrl).hostname.split(".")[0]}-auth-token`;
  await page.addInitScript(
    ([key, value]) => {
      localStorage.setItem(key, value);
      localStorage.setItem("clubuptree:onboardingDone", "1");
    },
    [storageKey, JSON.stringify(session)] as const,
  );
}

export async function pickClub(page: Page, name: string) {
  await page.goto("/club/switch");
  await page.getByLabel(new RegExp(name)).first().click();
  await page.waitForURL("**/home");
}

/** 활성 클럽이 메모리에만 있어서 새로고침 없이 앱 안에서 이동한다 */
export async function navigateInApp(page: Page, path: string) {
  await page.evaluate((to) => {
    window.history.pushState({}, "", to);
    window.dispatchEvent(new PopStateEvent("popstate", { state: {} }));
  }, path);
  await page.waitForFunction(
    (to) => window.location.pathname + window.location.search === to,
    path,
  );
}

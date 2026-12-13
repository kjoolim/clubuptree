import type { Page } from "@playwright/test";

// 데모 데이터(supabase/seed/demo.sql) 로그인·이동 헬퍼. scripts/screens.sh가 환경 변수를 넘긴다.

export const supabaseUrl = process.env.SUPABASE_URL ?? "http://127.0.0.1:54321";
export const anonKey = process.env.SUPABASE_ANON_KEY ?? "";

const DEMO_PASSWORD = "demo-pass-1234";
const DEMO_EMAIL = "demo@clubuptree.test";

/** 데모 회원 n번(demo_people)의 이메일. 1번은 김운영(운영자), 5번 정현우는 골프 클럽 일반 회원 */
export function demoEmail(n: number) {
  return n === 1 ? DEMO_EMAIL : `demo${String(n).padStart(2, "0")}@clubuptree.test`;
}

async function demoSession(email = DEMO_EMAIL) {
  const res = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: anonKey, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: DEMO_PASSWORD }),
  });
  if (!res.ok) throw new Error(`demo login failed: ${res.status} ${await res.text()}`);
  return (await res.json()) as Record<string, unknown>;
}

/** 데모 사용자로 REST·RPC를 직접 부를 때. 기본은 김운영(운영자) */
export async function demoRest(path: string, body?: unknown, email = DEMO_EMAIL) {
  const session = await demoSession(email);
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
  const text = await res.text();
  if (!text) return null;
  return JSON.parse(text) as unknown;
}

export async function signIn(page: Page, email = DEMO_EMAIL) {
  const session = await demoSession(email);
  const storageKey = `sb-${new URL(supabaseUrl).hostname.split(".")[0]}-auth-token`;
  await page.addInitScript(
    ([key, value]) => {
      localStorage.setItem(key, value);
      localStorage.setItem("clubuptree:onboardingDone", "1");
    },
    [storageKey, JSON.stringify(session)] as const,
  );
}

/** 세션을 한 번만 넣는다. signIn은 새로고침마다 세션을 다시 넣어서 로그아웃 유지 검사에 못 쓴다 */
export async function signInOnce(page: Page, email = DEMO_EMAIL) {
  const session = await demoSession(email);
  const storageKey = `sb-${new URL(supabaseUrl).hostname.split(".")[0]}-auth-token`;
  await page.goto("/login");
  await page.evaluate(
    ([key, value]) => {
      localStorage.setItem(key, value);
      localStorage.setItem("clubuptree:onboardingDone", "1");
    },
    [storageKey, JSON.stringify(session)] as const,
  );
  return { storageKey, refreshToken: String(session.refresh_token) };
}

export async function pickClub(page: Page, name: string) {
  await page.goto("/club/switch");
  await page.getByLabel(new RegExp(name)).first().click();
  await page.waitForURL("**/home");
}

/**
 * 앱 안에서 경로만 바꾼다(전체 새로고침 없음).
 * T-015a 이후 활성 클럽은 KeyValueStore에 남지만, 느린 부트스트랩을 피하려고
 * 캡처·연속 이동 시나리오에서는 여전히 이 헬퍼를 쓴다.
 */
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

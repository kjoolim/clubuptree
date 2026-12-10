import { mkdirSync, readFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

import { expect, test, type Page } from "@playwright/test";

// 화면 대조 (docs/audits/2026-12-10-conformance-audit.md 3.1, IMPLEMENTATION_GUIDE §0·§7)
// 데모 데이터(supabase/seed/demo.sql)로 로그인해 각 화면을 390×844로 캡처하고,
// 목업과 좌우로 붙인 합성본을 만든다. 픽셀 비교는 하지 않는다(사람이 본다).

const repoRoot = resolve(__dirname, "../../..");
const outDir = join(repoRoot, "artifacts/screens");
const compareDir = join(outDir, "compare");
const mockupDir = join(repoRoot, "docs/design/mockups/png");

const supabaseUrl = process.env.SUPABASE_URL ?? "http://127.0.0.1:54321";
const anonKey = process.env.SUPABASE_ANON_KEY ?? "";

const DEMO = { email: "demo@clubuptree.test", password: "demo-pass-1234" };
const EVENT = {
  golfRegular: "e0000000-0000-4000-8000-000000000001",
  golfTournamentDone: "e0000000-0000-4000-8000-000000000002",
  golfTournamentNext: "e0000000-0000-4000-8000-000000000003",
  jokguNext: "e0000000-0000-4000-8000-000000000011",
};

type Shot = {
  scr: string;
  title: string;
  path: string;
  mockup?: string;
  /** 구현이 없는 화면은 티켓을 적어 합성본에 표시한다 */
  missing?: string;
  /** 화면이 그려졌다고 볼 문구(없으면 네트워크 안정만 기다림) */
  ready?: RegExp;
};

const JOKGU: Shot[] = [
  { scr: "SCR-101", title: "클럽 홈", path: "/home", mockup: "Main" },
  {
    scr: "SCR-102",
    title: "일정 상세",
    path: `/event/${EVENT.jokguNext}`,
    mockup: "EventDetail",
    ready: /목요 정기전/,
  },
  { scr: "SCR-201", title: "기록 탭", path: "/record", mockup: "Record" },
  { scr: "SCR-301", title: "랭킹", path: "/rank", mockup: "Ranking" },
  { scr: "SCR-202", title: "족구 경기 입력", path: "/match/new/jokgu", mockup: "JokguInput" },
  { scr: "SCR-205", title: "편짜기", path: `/event/${EVENT.jokguNext}/teams`, mockup: "Teams" },
  { scr: "SCR-411", title: "규칙 검색", path: "/rules", mockup: "Rules", missing: "T-061 (M6)" },
  { scr: "SCR-420", title: "앨범·업로드", path: "/album", mockup: "Album", missing: "T-072 (M7)" },
  {
    scr: "SCR-106",
    title: "클럽 홈 편집",
    path: "/club/edit-home",
    mockup: "HomeEdit",
    missing: "T-066 (M6)",
  },
];

const GOLF: Shot[] = [
  { scr: "SCR-203", title: "골프 라운드 입력", path: "/match/new/golf", mockup: "GolfInput" },
  { scr: "SCR-206", title: "골프 조편성", path: `/event/${EVENT.golfTournamentNext}/groups` },
  { scr: "SCR-208", title: "월례회 순위", path: `/tournament/${EVENT.golfTournamentDone}` },
  { scr: "SCR-403", title: "일정 만들기", path: "/event/new" },
];

async function demoSession() {
  const res = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: anonKey, "Content-Type": "application/json" },
    body: JSON.stringify(DEMO),
  });
  if (!res.ok) throw new Error(`demo login failed: ${res.status} ${await res.text()}`);
  return (await res.json()) as Record<string, unknown>;
}

async function signIn(page: Page) {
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

async function pickClub(page: Page, name: string) {
  await page.goto("/club/switch");
  await page.getByLabel(new RegExp(name)).first().click();
  await page.waitForURL("**/home");
}

/** 활성 클럽이 메모리에만 있어서 새로고침 없이 앱 안에서 이동한다 */
async function navigateInApp(page: Page, path: string) {
  await page.evaluate((to) => {
    window.history.pushState({}, "", to);
    window.dispatchEvent(new PopStateEvent("popstate", { state: {} }));
  }, path);
  await page.waitForFunction((to) => window.location.pathname === to, path);
}

async function settle(page: Page, ready?: RegExp) {
  if (ready)
    await expect(page.getByText(ready).filter({ visible: true }).first()).toBeVisible({
      timeout: 15_000,
    });
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(600);
}

function dataUrl(file: string) {
  return `data:image/png;base64,${readFileSync(file).toString("base64")}`;
}

async function compose(page: Page, shot: Shot, capture: string) {
  const mockup = shot.mockup ? join(mockupDir, `${shot.mockup}.png`) : undefined;
  const left =
    mockup && existsSync(mockup)
      ? `<img src="${dataUrl(mockup)}" />`
      : `<div class="empty">목업 없음</div>`;
  const right = `<img src="${dataUrl(capture)}" />${
    shot.missing ? `<div class="badge">미구현 · ${shot.missing}</div>` : ""
  }`;
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    body{margin:0;background:#eaf2ec;font-family:sans-serif;color:#16211c}
    h1{font-size:18px;margin:12px 16px}
    .row{display:flex;gap:16px;padding:0 16px 16px}
    .col{width:390px}
    .col p{margin:0 0 6px;font-size:14px;color:#56645d}
    .frame{position:relative;width:390px;height:844px;background:#fff;overflow:hidden;border:1px solid #d5ddd8}
    .frame img{width:390px;display:block}
    .empty{height:100%;display:flex;align-items:center;justify-content:center;color:#7e8e85}
    .badge{position:absolute;top:8px;right:8px;background:#c62828;color:#fff;padding:4px 8px;border-radius:8px;font-size:13px}
  </style></head><body>
    <h1>${shot.scr} ${shot.title} · ${shot.path}</h1>
    <div class="row">
      <div class="col"><p>목업 ${shot.mockup ?? ""}</p><div class="frame">${left}</div></div>
      <div class="col"><p>구현</p><div class="frame">${right}</div></div>
    </div></body></html>`;
  const sheet = await page.context().newPage();
  await sheet.setViewportSize({ width: 828, height: 920 });
  await sheet.setContent(html);
  const file = join(compareDir, `${shot.scr}.png`);
  await sheet.screenshot({ path: file, fullPage: true });
  await sheet.close();
}

async function captureAll(page: Page, shots: Shot[]) {
  for (const shot of shots) {
    await test.step(`${shot.scr} ${shot.title}`, async () => {
      await navigateInApp(page, shot.path);
      await settle(page, shot.missing ? undefined : shot.ready);
      const file = join(outDir, `${shot.scr}.png`);
      mkdirSync(dirname(file), { recursive: true });
      await page.screenshot({ path: file });
      mkdirSync(compareDir, { recursive: true });
      await compose(page, shot, file);
    });
  }
}

test.describe("화면 대조 캡처", () => {
  test.beforeAll(() => {
    if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
  });

  test("족구 클럽 화면", async ({ page }) => {
    await signIn(page);
    await pickClub(page, "위시티 족구");
    await captureAll(page, JOKGU);
  });

  test("골프 클럽 화면", async ({ page }) => {
    await signIn(page);
    await pickClub(page, "위시티 자이 굿샷");
    await captureAll(page, GOLF);
  });
});

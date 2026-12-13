import { mkdirSync, readFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

import { expect, test, type Page } from "@playwright/test";

import { anonKey, navigateInApp, pickClub, signIn } from "./demo";

// 화면 대조 (docs/audits/2026-12-10-conformance-audit.md 3.1, IMPLEMENTATION_GUIDE §0·§7)
// 데모 데이터(supabase/seed/demo.sql)로 로그인해 각 화면을 390×844로 캡처하고,
// 목업과 좌우로 붙인 합성본을 만든다. 픽셀 비교는 하지 않는다(사람이 본다).

const repoRoot = resolve(__dirname, "../../..");
const outDir = join(repoRoot, "artifacts/screens");
const compareDir = join(outDir, "compare");
const mockupDir = join(repoRoot, "docs/design/mockups/png");
const refreshMockupDir = join(repoRoot, "docs/design/mockups/refresh/png");

function resolveMockupFile(name?: string) {
  if (!name) return undefined;
  const refresh = join(refreshMockupDir, `${name}.png`);
  if (existsSync(refresh)) return { path: refresh, label: `refresh/${name}` };
  const legacy = join(mockupDir, `${name}.png`);
  if (existsSync(legacy)) return { path: legacy, label: name };
  return undefined;
}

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
  {
    scr: "SCR-202",
    title: "족구 경기 입력",
    path: `/match/new/jokgu?eventId=${EVENT.jokguNext}`,
    mockup: "JokguInput",
    ready: /편성에서 불러왔어요/,
  },
  { scr: "SCR-205", title: "편짜기", path: `/event/${EVENT.jokguNext}/teams`, mockup: "Teams" },
  {
    scr: "SCR-411",
    title: "규칙 검색",
    path: "/rules?q=%EC%98%A4%EB%B9%84",
    mockup: "Rules",
    ready: /오비|OB|다르게 적용|공식/,
  },
  { scr: "SCR-415", title: "회칙 보기", path: "/bylaws", ready: /회칙/ },
  { scr: "SCR-416", title: "회칙 편집", path: "/bylaws/edit", ready: /회칙 편집|운영진만 회칙/ },
  { scr: "SCR-417", title: "회칙 이력", path: "/bylaws/history", ready: /회칙 이력|아직 이력이/ },
  {
    scr: "SCR-419",
    title: "앨범 목록",
    path: "/albums",
    ready: /앨범|아직 앨범이/,
  },
  {
    scr: "SCR-420",
    title: "앨범·업로드",
    path: "/albums",
    mockup: "Album",
    ready: /앨범|사진|올리기|아직/,
  },
  {
    scr: "SCR-106",
    title: "클럽 홈 편집",
    path: "/club/edit-home",
    mockup: "HomeEdit",
    ready: /클럽 홈 편집|홈에 보일 블록|회원에게 게시/,
  },
];

const GOLF: Shot[] = [
  { scr: "SCR-203", title: "골프 라운드 입력", path: "/match/new/golf", mockup: "GolfInput" },
  { scr: "SCR-206", title: "골프 조편성", path: `/event/${EVENT.golfTournamentNext}/groups` },
  // SCR-208·211은 목업이 없어 순위 목록 모양을 따른 Ranking과 나란히 둔다 (T-044a)
  {
    scr: "SCR-208",
    title: "월례회 순위",
    path: `/tournament/${EVENT.golfTournamentDone}`,
    mockup: "Ranking",
    ready: /네트 \d+/,
  },
  {
    scr: "SCR-211",
    title: "시상 결과",
    path: `/tournament/${EVENT.golfTournamentDone}/awards`,
    mockup: "Ranking",
    ready: /메달리스트/,
  },
  { scr: "SCR-403", title: "일정 만들기", path: "/event/new" },
  {
    scr: "SCR-413",
    title: "로컬 규칙 편집",
    path: "/rules/local/edit",
    ready: /우리 클럽 규칙|템플릿에서 추가|직접 쓰기/,
  },
  {
    scr: "SCR-414",
    title: "로컬 규칙 이력",
    path: "/rules/local/history",
    ready: /규칙이 바뀌었어요|확인한 회원|바뀐 내용/,
  },
  {
    scr: "SCR-418",
    title: "회칙 개정 투표 열기",
    path: "/bylaws/vote/new",
    ready: /회칙 투표 열기|투표에 올릴 개정안|이미 열린 투표/,
  },
  {
    scr: "SCR-418-consent",
    title: "회칙 동의",
    path: "/bylaws/consent",
    ready: /회칙 동의|지금 시행 중인 회칙/,
  },
  {
    scr: "SCR-438",
    title: "장소 관리",
    path: "/club/places",
    mockup: "Places",
    ready: /자주 쓰는 장소/,
  },
  { scr: "SCR-502", title: "내 정보", path: "/me", mockup: "Me", ready: /배지·칭호 도감/ },
  {
    scr: "SCR-503",
    title: "배지·칭호 도감",
    path: "/me/badges",
    // 전용 목업 PNG 없음 → 합성본에 '목업 없음'
    ready: /대표 배지/,
  },
  {
    scr: "SCR-502-profile",
    title: "내 프로필",
    path: "/me/profile",
    // SCR-504 축하 모달은 레벨이 오르기 전 데모에서는 안 뜬다. 전용 목업 없음.
    ready: /배지 고르기/,
  },
];

const LOGIN: Shot = {
  scr: "SCR-003",
  title: "로그인",
  path: "/login",
  mockup: "Login",
  ready: /비밀번호 없이 바로 시작해요/,
};

const ACCOUNT_LINK: Shot = {
  scr: "SCR-012b",
  title: "이미 가입된 이메일",
  path: "/account-link",
  mockup: "AccountLink",
  ready: /원래 방법으로 한 번 로그인하면/,
};

/** SCR-012b는 진행 상태(keyValueStore = IndexedDB clubuptree/kv)가 있어야 열린다 */
async function seedPendingLink(page: Page) {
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
      provider: "google",
      email: "minjun@example.com",
      providers: ["kakao"],
      stage: "confirm",
      createdAt: Date.now(),
    }),
  );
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
  const mockup = resolveMockupFile(shot.mockup);
  const left = mockup
    ? `<img src="${dataUrl(mockup.path)}" />`
    : `<div class="empty">목업 없음</div>`;
  const right = `<img src="${dataUrl(capture)}" />${
    shot.missing ? `<div class="badge">미구현 · ${shot.missing}</div>` : ""
  }`;
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    body{margin:0;background:#f7f5f0;font-family:sans-serif;color:#16211c}
    h1{font-size:18px;margin:12px 16px}
    .row{display:flex;gap:16px;padding:0 16px 16px}
    .col{width:390px}
    .col p{margin:0 0 6px;font-size:14px;color:#5f675f}
    .frame{position:relative;width:390px;height:844px;background:#fff;overflow:hidden;border:1px solid #e6e1d6}
    .frame img{width:390px;display:block}
    .empty{height:100%;display:flex;align-items:center;justify-content:center;color:#7a8079}
    .badge{position:absolute;top:8px;right:8px;background:#b4372a;color:#fff;padding:4px 8px;border-radius:8px;font-size:13px}
  </style></head><body>
    <h1>${shot.scr} ${shot.title} · ${shot.path}</h1>
    <div class="row">
      <div class="col"><p>목업 ${mockup?.label ?? shot.mockup ?? ""}</p><div class="frame">${left}</div></div>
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

  test("로그인 화면 (로그아웃 상태)", async ({ page }) => {
    await page.goto("/login");
    await captureAll(page, [LOGIN]);
  });

  test("이미 가입된 이메일 (로그아웃 상태, 목업 AccountLink)", async ({ page }) => {
    await page.goto("/login");
    await seedPendingLink(page);
    await page.goto(ACCOUNT_LINK.path);
    await captureAll(page, [ACCOUNT_LINK]);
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

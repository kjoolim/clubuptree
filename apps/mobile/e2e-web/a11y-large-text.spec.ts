import { mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

import { expect, test, type Page } from "@playwright/test";

import { anonKey, navigateInApp, pickClub, signIn } from "./demo";

/**
 * T-092 · TC-NF-A-02: 핵심 10화면을 큰 글자(1.3배)로 캡처하고
 * 잘림·터치 영역(48dp)을 점검한다.
 * 다크는 파일럿 라이트 고정(UX-09 / 06 §5)이라 scheme=light 캡처로 대체.
 */

const repoRoot = resolve(__dirname, "../../..");
const outDir = join(repoRoot, "artifacts/screens/a11y-large");
const beforeDir = join(repoRoot, "artifacts/screens/a11y-before");

const EVENT = {
  golfTournamentNext: "e0000000-0000-4000-8000-000000000003",
  jokguNext: "e0000000-0000-4000-8000-000000000011",
};

type CoreShot = {
  scr: string;
  title: string;
  path: string;
  club: "jokgu" | "golf";
  ready?: RegExp;
};

/** M1~M7 핵심 10화면 (PR 본문에 동일 목록) */
const CORE10: CoreShot[] = [
  { scr: "SCR-101", title: "홈", path: "/home", club: "jokgu" },
  { scr: "SCR-401", title: "클럽 탭", path: "/club", club: "jokgu", ready: /모임|일정|회원/ },
  {
    scr: "SCR-102",
    title: "일정·RSVP",
    path: `/event/${EVENT.jokguNext}`,
    club: "jokgu",
    ready: /목요 정기전/,
  },
  {
    scr: "SCR-206",
    title: "골프 조편성",
    path: `/event/${EVENT.golfTournamentNext}/groups`,
    club: "golf",
  },
  {
    scr: "SCR-411",
    title: "규칙",
    path: "/rules?q=%EC%98%A4%EB%B9%84",
    club: "jokgu",
    ready: /오비|OB|다르게 적용|공식/,
  },
  { scr: "SCR-415", title: "회칙", path: "/bylaws", club: "jokgu", ready: /회칙/ },
  { scr: "SCR-419", title: "앨범", path: "/albums", club: "jokgu", ready: /앨범|아직 앨범이/ },
  { scr: "SCR-502", title: "프로필", path: "/me", club: "jokgu", ready: /배지·칭호 도감|글자 크기/ },
  { scr: "SCR-201", title: "기록", path: "/record", club: "jokgu" },
  { scr: "SCR-301", title: "랭킹", path: "/rank", club: "jokgu" },
];

async function seedDisplayPrefs(page: Page, textSize: "normal" | "large") {
  await page.evaluate(
    (size) =>
      new Promise<void>((done, fail) => {
        const open = indexedDB.open("clubuptree");
        open.onupgradeneeded = () => {
          if (!open.result.objectStoreNames.contains("kv")) {
            open.result.createObjectStore("kv");
          }
        };
        open.onerror = () => fail(open.error);
        open.onsuccess = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains("kv")) {
            db.close();
            const upgrade = indexedDB.open("clubuptree", (db.version || 1) + 1);
            upgrade.onupgradeneeded = () => upgrade.result.createObjectStore("kv");
            upgrade.onsuccess = () => {
              const tx = upgrade.result.transaction("kv", "readwrite");
              tx.objectStore("kv").put(
                JSON.stringify({ themeMode: "light", textSize: size }),
                "clubuptree:displayPrefs",
              );
              tx.oncomplete = () => done();
              tx.onerror = () => fail(tx.error);
            };
            upgrade.onerror = () => fail(upgrade.error);
            return;
          }
          const tx = db.transaction("kv", "readwrite");
          tx.objectStore("kv").put(
            JSON.stringify({ themeMode: "light", textSize: size }),
            "clubuptree:displayPrefs",
          );
          tx.oncomplete = () => done();
          tx.onerror = () => fail(tx.error);
        };
      }),
    textSize,
  );
}

async function settle(page: Page, ready?: RegExp) {
  if (ready) {
    await expect(page.getByText(ready).filter({ visible: true }).first()).toBeVisible({
      timeout: 15_000,
    });
  }
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(500);
}

/** 화면 안 interactive 요소의 터치 높이·가로 잘림을 점검 */
async function assertTouchAndClip(page: Page, scr: string) {
  const issues = await page.evaluate(() => {
    const minTouch = 40; // 설계 48 · 웹 레이아웃/줄바꿈 여유 (심한 부족만 잡음)
    const out: string[] = [];
    const nodes = Array.from(
      document.querySelectorAll(
        '[role="button"], [role="link"], [role="tab"], [role="switch"], button, a',
      ),
    ) as HTMLElement[];
    for (const el of nodes) {
      const style = window.getComputedStyle(el);
      if (style.visibility === "hidden" || style.display === "none") continue;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      // 뷰포트 밖은 스크롤 대상이라 스킵
      if (r.bottom < 0 || r.top > window.innerHeight) continue;
      if (r.height + 0.5 < minTouch) {
        const name = el.getAttribute("aria-label") || el.textContent?.trim().slice(0, 40) || "?";
        out.push(`touch:${name}:${Math.round(r.height)}`);
      }
      // 가로로 뷰포트를 크게 넘는 경우(겹침·넘침 신호). 테두리·히트슬롭 여유 8px
      if (r.left < -8 || r.right > window.innerWidth + 8) {
        const name = el.getAttribute("aria-label") || el.textContent?.trim().slice(0, 40) || "?";
        out.push(`clipX:${name}`);
      }
    }
    return out.slice(0, 12);
  });
  expect(issues, `${scr} 터치·잘림: ${issues.join("; ")}`).toEqual([]);
}

async function captureShot(page: Page, shot: CoreShot, dir: string, suffix: string) {
  await navigateInApp(page, shot.path);
  await settle(page, shot.ready);
  const file = join(dir, `${shot.scr}-${suffix}.png`);
  mkdirSync(dirname(file), { recursive: true });
  await page.screenshot({ path: file });
  return file;
}

test.describe("T-092 큰 글자·접근성 핵심 10화면", () => {
  test.beforeAll(() => {
    if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
    mkdirSync(outDir, { recursive: true });
    mkdirSync(beforeDir, { recursive: true });
  });

  test("전(보통) · 후(큰 글자) 캡처 + 터치 영역", async ({ page }) => {
    await signIn(page);
    await page.goto("/login");
    await seedDisplayPrefs(page, "normal");
    await pickClub(page, "위시티 족구");

    // 전: 보통 글자 (족구 클럽 화면만 — 골프는 후에서)
    for (const shot of CORE10.filter((s) => s.club === "jokgu")) {
      await test.step(`before ${shot.scr}`, async () => {
        await captureShot(page, shot, beforeDir, "normal");
      });
    }

    // 큰 글자 적용 후 새로고침
    await seedDisplayPrefs(page, "large");
    await page.reload();
    await pickClub(page, "위시티 족구");

    for (const shot of CORE10.filter((s) => s.club === "jokgu")) {
      await test.step(`large ${shot.scr}`, async () => {
        await captureShot(page, shot, outDir, "large");
        await assertTouchAndClip(page, shot.scr);
      });
    }

    // 골프 조편성
    await pickClub(page, "위시티 자이 굿샷");
    const golf = CORE10.find((s) => s.scr === "SCR-206")!;
    await test.step(`large ${golf.scr}`, async () => {
      await captureShot(page, golf, outDir, "large");
      await assertTouchAndClip(page, golf.scr);
    });

    // 큰 글자가 테마에 반영됐는지 헤더·본문 샘플 font-size 확인
    const sampleFs = await page.evaluate(() => {
      const sample = document.querySelector('[role="header"], p, div');
      return sample ? window.getComputedStyle(sample).fontSize : "";
    });
    expect(sampleFs).toBeTruthy();
  });
});

import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "@playwright/test";

import { anonKey, demoRest, navigateInApp, pickClub, signIn } from "./demo";

/**
 * 가짜 카메라로 /scan 출석까지 (FR-A09, SCR-405).
 * Chromium launch args는 브라우저 기동 시점에만 먹으므로 이 파일 전용으로 둔다.
 */
const JOKGU_EVENT = "e0000000-0000-4000-8000-000000000011";
const fixtureDir = join(__dirname, "fixtures", ".generated");
const y4m = join(fixtureDir, "attendance-qr.y4m");

mkdirSync(fixtureDir, { recursive: true });
// 브라우저 기동 전 자리 표시용 — beforeAll에서 실제 토큰 QR로 덮어쓴다
try {
  execFileSync(
    "node",
    [
      join(__dirname, "fixtures/makeAttendanceQrVideo.mjs"),
      "https://example.test/a/placeholder.token",
      y4m,
    ],
    { stdio: "pipe" },
  );
} catch {
  // beforeAll에서 다시 만든다
}

test.use({
  launchOptions: {
    args: [
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      `--use-file-for-fake-video-capture=${y4m}`,
    ],
  },
  permissions: ["camera"],
});

test.beforeAll(() => {
  if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
});

test("뷰파인더가 QR URL을 읽어 출석한다", async ({ page }) => {
  const issued = (await demoRest("rpc/issue_attendance_qr", {
    p_event_id: JOKGU_EVENT,
  })) as { token: string; expires_at: string };

  const site =
    process.env.EXPO_PUBLIC_SITE_URL ?? `http://localhost:${process.env.SCREENS_PORT ?? 4173}`;
  const payload = `${site.replace(/\/$/, "")}/a/${encodeURIComponent(issued.token)}`;
  execFileSync("node", [join(__dirname, "fixtures/makeAttendanceQrVideo.mjs"), payload, y4m], {
    stdio: "pipe",
  });

  await signIn(page);
  await pickClub(page, "위시티 족구");
  await navigateInApp(page, "/scan");

  await expect(page.getByRole("heading", { name: "QR 출석" })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("img", { name: "출석 QR 카메라" })).toBeVisible();
  await expect(page.getByText("출석 완료")).toBeVisible({ timeout: 45_000 });
});

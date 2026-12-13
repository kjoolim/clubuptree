import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { expect, test } from "@playwright/test";

const repoRoot = resolve(__dirname, "../../..");
const compareDir = join(repoRoot, "artifacts/screens/compare");
const screensDir = join(repoRoot, "artifacts/screens");

function dataUrl(file: string) {
  return `data:image/png;base64,${readFileSync(file).toString("base64")}`;
}

/**
 * WEB-08 전용 목업 행 없음(IMPLEMENTATION_GUIDE) → 정책/폼 페이지 레이아웃 대조.
 * 왼쪽: 개인정보(보관·삭제) 참고, 오른쪽: /account/delete 구현.
 */
test("WEB-08 목업 대조 캡처", async ({ page }) => {
  mkdirSync(screensDir, { recursive: true });
  mkdirSync(compareDir, { recursive: true });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/account/delete");
  await expect(page.getByRole("heading", { level: 1, name: "계정 삭제" })).toBeVisible();

  const capture = join(screensDir, "WEB-08.png");
  await page.screenshot({ path: capture, fullPage: false });

  const mockup = join(repoRoot, "docs/design/mockups/png/Landing-mobile.png");
  const leftLabel = "참고(전용 목업 없음 · 정책/폼)";
  const left = existsSync(mockup)
    ? `<img src="${dataUrl(mockup)}" alt="참고 레이아웃" />`
    : "목업 없음";
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    body{margin:0;background:#eaf2ec;font-family:sans-serif;color:#16211c}
    h1{font-size:18px;margin:12px 16px}
    .row{display:flex;gap:16px;padding:0 16px 16px}
    .col{width:390px}
    .col p{margin:0 0 6px;font-size:14px;color:#56645d}
    .frame{width:390px;height:844px;background:#fff;overflow:hidden;border:1px solid #d5ddd8}
    .frame img{width:390px;display:block}
  </style></head><body>
    <h1>WEB-08 /account/delete</h1>
    <div class="row">
      <div class="col"><p>${leftLabel}</p><div class="frame">${left}</div></div>
      <div class="col"><p>구현</p><div class="frame"><img src="${dataUrl(capture)}" alt="구현" /></div></div>
    </div></body></html>`;

  const sheet = await page.context().newPage();
  await sheet.setViewportSize({ width: 828, height: 920 });
  await sheet.setContent(html);
  await sheet.screenshot({ path: join(compareDir, "WEB-08.png"), fullPage: true });
  await sheet.close();
});

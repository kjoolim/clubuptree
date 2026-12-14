import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { expect, test } from "@playwright/test";

const repoRoot = resolve(__dirname, "../../..");
const compareDir = join(repoRoot, "artifacts/screens/compare");
const screensDir = join(repoRoot, "artifacts/screens");

function dataUrl(file: string) {
  return `data:image/png;base64,${readFileSync(file).toString("base64")}`;
}

/** 목업 Landing-mobile ↔ 구현 390×844 합성 (IMPLEMENTATION_GUIDE §6·감사 §4) */
test("WEB-01 목업 대조 캡처", async ({ page }) => {
  mkdirSync(screensDir, { recursive: true });
  mkdirSync(compareDir, { recursive: true });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  const capture = join(screensDir, "WEB-01.png");
  await page.screenshot({ path: capture, fullPage: false });

  const mockup = join(repoRoot, "docs/design/mockups/png/Landing-mobile.png");
  const left = existsSync(mockup) ? `<img src="${dataUrl(mockup)}" />` : "목업 없음";
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    body{margin:0;background:#eaf2ec;font-family:sans-serif;color:#16211c}
    h1{font-size:18px;margin:12px 16px}
    .row{display:flex;gap:16px;padding:0 16px 16px}
    .col{width:390px}
    .col p{margin:0 0 6px;font-size:14px;color:#56645d}
    .frame{width:390px;height:844px;background:#fff;overflow:hidden;border:1px solid #d5ddd8}
    .frame img{width:390px;display:block}
  </style></head><body>
    <h1>WEB-01 랜딩</h1>
    <div class="row">
      <div class="col"><p>목업 Landing-mobile</p><div class="frame">${left}</div></div>
      <div class="col"><p>구현</p><div class="frame"><img src="${dataUrl(capture)}" /></div></div>
    </div></body></html>`;

  const sheet = await page.context().newPage();
  await sheet.setViewportSize({ width: 828, height: 920 });
  await sheet.setContent(html);
  await sheet.screenshot({ path: join(compareDir, "WEB-01.png"), fullPage: true });
  await sheet.close();
});

/** 데스크톱 히어로·기능 4카드 (1280) */
test("WEB-01 데스크톱 캡처 1280", async ({ page }) => {
  mkdirSync(screensDir, { recursive: true });

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "배드민턴" })).toBeVisible();

  await page.screenshot({ path: join(screensDir, "WEB-01-1280.png"), fullPage: false });

  await page.locator("#features").scrollIntoViewIfNeeded();
  await page.screenshot({
    path: join(screensDir, "WEB-01-1280-features.png"),
    fullPage: false,
  });
});

import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import type { Page } from "@playwright/test";

// 목업과 구현 캡처를 좌우로 붙인 화면 대조 합성본 (IMPLEMENTATION_GUIDE §7)
// 화면 일부(시트·영역)를 따로 찍는 E2E가 쓴다. 화면 전체는 screens.spec.ts.

export const repoRoot = resolve(__dirname, "../../..");
export const compareDir = join(repoRoot, "artifacts/screens/compare");

function dataUrl(file: string) {
  return `data:image/png;base64,${readFileSync(file).toString("base64")}`;
}

/** 지금 화면을 artifacts/screens/<name>.png로 찍고 목업과 붙여 compare/<name>.png로 남긴다 */
export async function captureWithMockup(
  page: Page,
  opts: { name: string; title: string; mockup: string },
) {
  const capture = join(repoRoot, "artifacts/screens", `${opts.name}.png`);
  mkdirSync(compareDir, { recursive: true });
  await page.screenshot({ path: capture });
  const mockup = join(repoRoot, "docs/design/mockups/png", `${opts.mockup}.png`);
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
    <h1>${opts.title}</h1>
    <div class="row">
      <div class="col"><p>목업 ${opts.mockup}</p><div class="frame">${left}</div></div>
      <div class="col"><p>구현</p><div class="frame"><img src="${dataUrl(capture)}" /></div></div>
    </div></body></html>`;
  const sheet = await page.context().newPage();
  await sheet.setViewportSize({ width: 828, height: 920 });
  await sheet.setContent(html);
  await sheet.screenshot({ path: join(compareDir, `${opts.name}.png`), fullPage: true });
  await sheet.close();
}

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

const mockupPngDir = join(repoRoot, "docs/design/mockups/png");
const refreshPngDir = join(repoRoot, "docs/design/mockups/refresh/png");

/** 리프레시 목업이 있으면 그걸 쓰고, 없으면 기존 png/ */
export function resolveMockupPath(mockup: string) {
  const refresh = join(refreshPngDir, `${mockup}.png`);
  if (existsSync(refresh)) return { path: refresh, label: `refresh/${mockup}` };
  const legacy = join(mockupPngDir, `${mockup}.png`);
  if (existsSync(legacy)) return { path: legacy, label: mockup };
  return null;
}

/** 지금 화면을 artifacts/screens/<name>.png로 찍고 목업과 붙여 compare/<name>.png로 남긴다 */
export async function captureWithMockup(
  page: Page,
  opts: { name: string; title: string; mockup: string },
) {
  const capture = join(repoRoot, "artifacts/screens", `${opts.name}.png`);
  mkdirSync(compareDir, { recursive: true });
  await page.screenshot({ path: capture });
  const resolved = resolveMockupPath(opts.mockup);
  const left = resolved ? `<img src="${dataUrl(resolved.path)}" />` : "목업 없음";
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    body{margin:0;background:#f7f5f0;font-family:sans-serif;color:#16211c}
    h1{font-size:18px;margin:12px 16px}
    .row{display:flex;gap:16px;padding:0 16px 16px}
    .col{width:390px}
    .col p{margin:0 0 6px;font-size:14px;color:#5f675f}
    .frame{width:390px;height:844px;background:#fff;overflow:hidden;border:1px solid #e6e1d6}
    .frame img{width:390px;display:block}
  </style></head><body>
    <h1>${opts.title}</h1>
    <div class="row">
      <div class="col"><p>목업 ${resolved?.label ?? opts.mockup}</p><div class="frame">${left}</div></div>
      <div class="col"><p>구현</p><div class="frame"><img src="${dataUrl(capture)}" /></div></div>
    </div></body></html>`;
  const sheet = await page.context().newPage();
  await sheet.setViewportSize({ width: 828, height: 920 });
  await sheet.setContent(html);
  await sheet.screenshot({ path: join(compareDir, `${opts.name}.png`), fullPage: true });
  await sheet.close();
}

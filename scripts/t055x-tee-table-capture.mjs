/**
 * T-055x B: 티타임 표 390px · 글자 1.3배에서 줄바꿈·말줄임 없음 캡처 (라이트).
 *
 *   node scripts/t055x-tee-table-capture.mjs
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const compareDir = join(root, "artifacts/screens/compare");

const C = {
  bg: "#f7f5f0",
  surface: "#ffffff",
  ink: "#16211c",
  inkMuted: "#5f675f",
  line: "#e6e1d6",
  lineStrong: "#7a8079",
  brandSoft: "#e7f1ea",
  brandText: "#1f5c45",
};

function pageHtml(scale) {
  const fs = (17 * scale).toFixed(1);
  const cap = (14 * scale).toFixed(1);
  const label = (16 * scale).toFixed(1);
  return `<!doctype html><html><head><meta charset="utf-8">
<style>
  *{box-sizing:border-box}
  body{margin:0;background:${C.bg};font-family:ui-sans-serif,system-ui,sans-serif;color:${C.ink}}
  .phone{width:390px;min-height:844px;background:${C.bg};padding:16px}
  .card{background:${C.surface};border:1px solid ${C.line};border-radius:18px;padding:16px}
  h1{font-size:${label}px;margin:0 0 12px;font-weight:600}
  .row{display:flex;align-items:center;gap:4px;margin:8px 0;flex-wrap:nowrap}
  .g{flex:0 0 48px;font-weight:600;font-size:${label}px;white-space:nowrap}
  .t{flex:0 0 84px;width:84px;min-width:84px;max-width:84px;height:48px;border:1px solid ${C.lineStrong};
     border-radius:14px;display:flex;align-items:center;justify-content:center;
     font-variant-numeric:tabular-nums;font-size:${fs}px;white-space:nowrap;overflow:hidden}
  .c{flex:1 1 0;min-width:0;display:flex;align-items:center;gap:4px}
  .name{flex:1 1 0;min-width:0;height:48px;border:1px solid ${C.lineStrong};border-radius:14px;
        display:flex;align-items:center;padding:0 4px;font-size:${fs}px;white-space:nowrap;overflow:hidden}
  .half{flex:0 0 48px;width:48px;min-width:48px;max-width:48px;height:48px;padding:0;
        border:1px solid ${C.lineStrong};border-radius:999px;
        display:flex;align-items:center;justify-content:center;font-size:${cap}px;white-space:nowrap;overflow:hidden;background:${C.surface}}
  .half.on{background:${C.brandSoft};border-color:${C.brandText};color:${C.brandText}}
  .chip{display:inline-flex;align-items:center;background:${C.brandSoft};color:${C.brandText};
        border-radius:999px;padding:4px 12px;font-size:${cap}px;white-space:nowrap;margin-top:8px}
  .group{background:${C.surface};border:1px solid ${C.line};border-radius:18px;padding:12px;margin-top:12px}
  .muted{color:${C.inkMuted};font-size:${cap}px}
</style></head><body>
<div class="phone">
  <div class="card" aria-label="티타임 표">
    <h1>티타임 표</h1>
    <div class="row"><div class="g muted">조</div><div class="t muted" style="border:0;height:auto">시간</div><div class="muted">코스</div></div>
    <div class="row" data-row="1">
      <div class="g">1조</div>
      <div class="t" data-time>07:30</div>
      <div class="c">
        <div class="name">레이크</div>
        <div class="half on">OUT</div>
        <div class="half">IN</div>
      </div>
    </div>
    <div class="row" data-row="2">
      <div class="g">2조</div>
      <div class="t" data-time>07:30</div>
      <div class="c">
        <div class="name">밸리</div>
        <div class="half">OUT</div>
        <div class="half on">IN</div>
      </div>
    </div>
    <div class="row" data-row="3">
      <div class="g">3조</div>
      <div class="t" data-time>07:37</div>
      <div class="c">
        <div class="name">마운틴</div>
        <div class="half">OUT</div>
        <div class="half on">IN</div>
      </div>
    </div>
  </div>
  <div class="group">
    <div style="font-weight:600;font-size:${label}px">1조 <span class="muted">평균 핸디 13.3 · 3명</span></div>
    <div class="chip" data-chip>07:30 · 레이크 OUT</div>
  </div>
</div>
</body></html>`;
}

async function shot(page, name, scale) {
  await page.setContent(pageHtml(scale), { waitUntil: "load" });
  await page.setViewportSize({ width: 390, height: 844 });
  const times = await page.locator("[data-time]").all();
  const names = await page.locator(".name").all();
  const rows = await page.locator("[data-row]").all();
  const chip = page.locator("[data-chip]");
  for (const el of times) {
    const box = await el.boundingBox();
    if (!box) throw new Error("time cell missing");
    if (Math.round(box.width) !== 84) throw new Error(`time width ${box.width} != 84`);
    if (box.height > 52) throw new Error(`time wrapped height ${box.height}`);
    const overflow = await el.evaluate((n) => n.scrollWidth > n.clientWidth + 1);
    if (overflow) throw new Error("time ellipsis/overflow");
  }
  for (const el of names) {
    const overflow = await el.evaluate((n) => n.scrollWidth > n.clientWidth + 1);
    if (overflow) throw new Error("course name ellipsis/overflow");
  }
  for (const el of rows) {
    const box = await el.boundingBox();
    if (!box) throw new Error("row missing");
    if (box.height > 56) throw new Error(`row wrapped height ${box.height}`);
  }
  const chipBox = await chip.boundingBox();
  if (!chipBox) throw new Error("chip missing");
  const chipOverflow = await chip.evaluate((n) => n.scrollWidth > n.clientWidth + 1);
  if (chipOverflow) throw new Error("chip ellipsis");
  if (chipBox.height > 36 * scale + 8) throw new Error(`chip wrapped ${chipBox.height}`);
  const chipText = (await chip.textContent())?.trim();
  if (chipText !== "07:30 · 레이크 OUT") throw new Error(`chip text ${chipText}`);
  await page.locator(".phone").screenshot({ path: join(compareDir, name) });
}

const browser = await chromium.launch();
const page = await browser.newPage();
mkdirSync(compareDir, { recursive: true });
await shot(page, "SCR-206-tee-table.png", 1);
await shot(page, "SCR-206-tee-table-1.3.png", 1.3);
await browser.close();
writeFileSync(
  join(compareDir, "SCR-206-tee-table.txt"),
  "390px light, scale 1.0 and 1.3: time col 84px tabular-nums, no wrap/ellipsis; chip 07:30 · 레이크 OUT\n",
);
console.log("wrote artifacts/screens/compare/SCR-206-tee-table.png and -1.3.png");

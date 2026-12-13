/**
 * T-210: 리프레시 목업(refresh/png)과 공통 컴포넌트 키트·기존 화면 캡처를 나란히 합성.
 * 로컬 Supabase 없이 Playwright만으로 artifacts/screens/compare 에 남긴다.
 *
 *   node scripts/t210-refresh-compare.mjs
 */
import { mkdirSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const refreshDir = join(root, "docs/design/mockups/refresh/png");
const screensDir = join(root, "artifacts/screens");
const compareDir = join(screensDir, "compare");

const COLORS = {
  bg: "#f7f5f0",
  surface: "#ffffff",
  surfaceAlt: "#f2eee5",
  ink: "#16211c",
  inkMuted: "#5f675f",
  line: "#e6e1d6",
  lineSoft: "#efebe2",
  lineStrong: "#7a8079",
  brand: "#1f5c45",
  onBrand: "#ffffff",
  brandSoft: "#e7f1ea",
  brandText: "#1f5c45",
  accent: "#87672c",
  onAccent: "#ffffff",
};

const PAIRS = [
  { name: "SCR-101", title: "클럽 홈", mockup: "Main", capture: "SCR-101.png" },
  { name: "SCR-102", title: "일정 상세", mockup: "EventDetail", capture: "SCR-102.png" },
  { name: "SCR-301", title: "랭킹", mockup: "Ranking", capture: "SCR-301.png" },
  { name: "SCR-005a", title: "클럽 선택", mockup: "ClubSelect", capture: "SCR-005a.png" },
  { name: "SCR-204", title: "스코어카드", mockup: "Scorecard", capture: "SCR-204.png" },
];

function dataUrl(file) {
  return `data:image/png;base64,${readFileSync(file).toString("base64")}`;
}

function kitHtml() {
  const c = COLORS;
  return `<!doctype html><html><head><meta charset="utf-8">
<style>
  *{box-sizing:border-box}
  body{margin:0;background:${c.bg};color:${c.ink};font-family:system-ui,sans-serif;width:390px}
  .pad{padding:16px;display:flex;flex-direction:column;gap:14px}
  .section{font-size:12px;letter-spacing:.14em;font-weight:600;color:${c.inkMuted};text-transform:uppercase}
  .card{background:${c.surface};border:1px solid ${c.line};border-radius:18px;padding:16px}
  .hero{background:${c.brand};color:${c.bg};border-radius:24px;padding:20px;box-shadow:0 8px 20px rgba(22,33,28,.12)}
  .hero .section{color:${c.brandSoft}}
  .row{min-height:52px;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid ${c.lineSoft};padding:12px 0}
  .row:last-child{border-bottom:0}
  .btn{height:48px;border-radius:14px;border:0;font-weight:600;font-size:16px;padding:0 16px}
  .btn-primary{background:${c.brand};color:${c.onBrand}}
  .btn-inverse{background:${c.bg};color:${c.brandText}}
  .btn-secondary{background:transparent;border:1px solid ${c.lineStrong};color:${c.ink}}
  .seg{display:flex;gap:0;background:${c.surfaceAlt};border-radius:12px;padding:3px}
  .seg button{flex:1;height:40px;border:0;border-radius:10px;background:transparent;color:${c.inkMuted};font-weight:600}
  .seg button[aria-selected="true"]{background:${c.surface};color:${c.ink};box-shadow:0 1px 3px rgba(22,33,28,.06)}
  .avatar{position:relative;width:48px;height:48px;border-radius:999px;background:${c.brandSoft};display:flex;align-items:center;justify-content:center;font-weight:700;color:${c.brandText};box-shadow:0 0 0 2px ${c.bg},0 0 0 4px ${c.accent}}
  .avatar span{position:absolute;bottom:-4px;right:-6px;background:${c.accent};color:${c.onAccent};font-size:10px;font-weight:700;padding:1px 5px;border-radius:8px;border:1.5px solid ${c.bg};font-variant-numeric:tabular-nums}
  .tabs{display:grid;grid-template-columns:repeat(4,1fr);height:64px;background:${c.surface};border-top:1px solid ${c.line}}
  .tabs a{display:flex;align-items:center;justify-content:center;font-size:13px;color:${c.lineStrong};text-decoration:none}
  .tabs a.active{color:${c.brand};font-weight:700}
  h1{font-size:22px;margin:0 0 4px}
  p{margin:0;font-size:14px;color:${c.inkMuted}}
</style></head><body>
<div class="pad">
  <div class="section">T-210 · UI kit</div>
  <div class="hero">
    <div class="section">Next round</div>
    <h1 style="color:${c.bg}">12월 월례회</h1>
    <p style="color:${c.brandSoft}">브랜드 면 + 아이보리 버튼</p>
    <div style="display:flex;gap:8px;margin-top:16px">
      <button class="btn btn-inverse" style="flex:1">참석</button>
      <button class="btn btn-secondary" style="flex:1;border-color:rgba(247,245,240,.35);color:${c.bg}">불참</button>
    </div>
  </div>
  <div class="card">
    <div class="section" style="margin-bottom:8px">2026 시즌 · 필드 핸디</div>
    <div class="row"><span>박정훈</span><strong style="font-variant-numeric:tabular-nums">8.4</strong></div>
    <div class="row"><span>이성민</span><strong style="font-variant-numeric:tabular-nums">10.1</strong></div>
  </div>
  <div class="seg" role="tablist">
    <button role="tab" aria-selected="true">필드</button>
    <button role="tab" aria-selected="false">스크린</button>
  </div>
  <div style="display:flex;gap:12px;align-items:center">
    <div class="avatar">민<span>12</span></div>
    <button class="btn btn-primary">저장</button>
    <button class="btn btn-secondary">취소</button>
  </div>
</div>
<nav class="tabs" aria-label="탭">
  <a class="active" href="#">홈</a><a href="#">기록</a><a href="#">랭킹</a><a href="#">클럽</a>
</nav>
</body></html>`;
}

function compareHtml({ title, leftLabel, leftSrc, rightLabel, rightHtmlOrImg }) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    body{margin:0;background:${COLORS.bg};font-family:sans-serif;color:${COLORS.ink}}
    h1{font-size:18px;margin:12px 16px}
    .row{display:flex;gap:16px;padding:0 16px 16px}
    .col{width:390px}
    .col p{margin:0 0 6px;font-size:14px;color:${COLORS.inkMuted}}
    .frame{width:390px;height:844px;background:#fff;overflow:hidden;border:1px solid ${COLORS.line}}
    .frame img{width:390px;display:block}
  </style></head><body>
    <h1>${title}</h1>
    <div class="row">
      <div class="col"><p>${leftLabel}</p><div class="frame">${leftSrc}</div></div>
      <div class="col"><p>${rightLabel}</p><div class="frame">${rightHtmlOrImg}</div></div>
    </div>
  </body></html>`;
}

async function main() {
  mkdirSync(compareDir, { recursive: true });
  mkdirSync(screensDir, { recursive: true });

  const browser = await chromium.launch();
  const page = await browser.newPage();

  // 공통 컴포넌트 키트 캡처
  await page.setViewportSize({ width: 390, height: 844 });
  await page.setContent(kitHtml());
  const kitPath = join(screensDir, "T-210-ui-kit.png");
  await page.screenshot({ path: kitPath });
  console.log("wrote", kitPath);

  // 키트 ↔ refresh overview 비교
  const overview = join(root, "docs/design/mockups/refresh/overview.png");
  if (existsSync(overview)) {
    await page.setViewportSize({ width: 828, height: 920 });
    await page.setContent(
      compareHtml({
        title: "T-210 토큰·공통 컴포넌트 (리프레시)",
        leftLabel: "refresh/overview",
        leftSrc: `<img src="${dataUrl(overview)}" style="width:390px;height:auto" />`,
        rightLabel: "구현 UI kit",
        rightHtmlOrImg: `<img src="${dataUrl(kitPath)}" />`,
      }),
    );
    const out = join(compareDir, "T-210-ui-kit.png");
    await page.screenshot({ path: out, fullPage: true });
    console.log("wrote", out);
  }

  for (const pair of PAIRS) {
    const mockup = join(refreshDir, `${pair.mockup}.png`);
    if (!existsSync(mockup)) {
      console.warn("skip missing mockup", mockup);
      continue;
    }
    const capture = join(screensDir, pair.capture);
    const right = existsSync(capture)
      ? `<img src="${dataUrl(capture)}" />`
      : `<img src="${dataUrl(kitPath)}" />`;
    const rightLabel = existsSync(capture) ? `구현 ${pair.capture}` : "구현 UI kit (화면 캡처 대기)";
    await page.setViewportSize({ width: 828, height: 920 });
    await page.setContent(
      compareHtml({
        title: `${pair.name} ${pair.title} · T-210`,
        leftLabel: `refresh/${pair.mockup}`,
        leftSrc: `<img src="${dataUrl(mockup)}" />`,
        rightLabel,
        rightHtmlOrImg: right,
      }),
    );
    const out = join(compareDir, `${pair.name}-refresh.png`);
    await page.screenshot({ path: out, fullPage: true });
    // 기존 SCR-*.png compare도 리프레시 목업 기준으로 갱신
    await page.screenshot({ path: join(compareDir, `${pair.name}.png`), fullPage: true });
    console.log("wrote", out);
  }

  // 토큰 스와치 요약 (PR용)
  writeFileSync(
    join(compareDir, "T-210-tokens.txt"),
    [
      "T-210 light tokens",
      ...Object.entries(COLORS).map(([k, v]) => `${k}=${v}`),
      "radius.card=18",
      "lineSoft=#efebe2",
      "body=17 (unchanged)",
    ].join("\n") + "\n",
  );

  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

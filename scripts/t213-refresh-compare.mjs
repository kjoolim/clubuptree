/**
 * T-213: 리프레시 목업(Scorecard)과 구현 캡처를 나란히 합성.
 * 화면 캡처가 없으면 정적 HTML 구현 미리보기를 오른쪽에 둔다.
 *
 *   node scripts/t213-refresh-compare.mjs
 */
import { mkdirSync, existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const refreshDir = join(root, "docs/design/mockups/refresh/png");
const screensDir = join(root, "artifacts/screens");
const compareDir = join(screensDir, "compare");

const C = {
  bg: "#f7f5f0",
  surface: "#ffffff",
  surfaceAlt: "#f2eee5",
  ink: "#16211c",
  inkMuted: "#5f675f",
  line: "#e6e1d6",
  lineSoft: "#efebe2",
  lineStrong: "#7a8079",
  brand: "#1f5c45",
  brandSoft: "#e7f1ea",
  brandText: "#1f5c45",
  accent: "#87672c",
  success: "#1f7a55",
  scoreDouble: "#5c4a2a",
};

function dataUrl(file) {
  return `data:image/png;base64,${readFileSync(file).toString("base64")}`;
}

function mark(v, p) {
  const d = v - p;
  const base =
    "width:26px;height:26px;display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;font-weight:600;font-variant-numeric:tabular-nums;font-size:13px;";
  if (d <= -2)
    return (
      base +
      `border-radius:50%;border:1.5px solid ${C.brand};box-shadow:0 0 0 2px #fff,0 0 0 3.5px ${C.brand};color:${C.brandText}`
    );
  if (d === -1) return base + `border-radius:50%;border:1.5px solid ${C.brand};color:${C.brandText}`;
  if (d === 0) return base;
  if (d === 1) return base + `border:1.5px solid ${C.accent};color:${C.scoreDouble}`;
  return base + `background:${C.scoreDouble};color:#fff`;
}

function scorecardPreview() {
  const pars = [4, 4, 3, 5, 4, 4, 3, 4, 5, 4, 5, 3, 4, 4, 4, 3, 5, 4];
  const players = [
    { name: "나", s: [5, 4, 2, 7, 5, 4, 4, 5, 5, 4, 6, 3, 6, 5, 4, 4, 6, 4] },
    { name: "박정훈", s: [4, 4, 2, 5, 5, 4, 3, 5, 5, 5, 5, 3, 4, 5, 4, 3, 6, 4] },
    { name: "김도윤", s: [5, 5, 4, 6, 5, 4, 3, 5, 6, 5, 6, 4, 5, 5, 4, 4, 6, 5] },
  ];
  const half = (from, label) => {
    const holes = Array.from({ length: 9 }, (_, i) => from + i + 1);
    const ps = pars.slice(from, from + 9);
    const parSum = ps.reduce((a, b) => a + b, 0);
    const rows = players
      .map((p) => {
        const ss = p.s.slice(from, from + 9);
        const sum = ss.reduce((a, b) => a + b, 0);
        const cells = ss
          .map((v, i) => `<div class="cell"><span style="${mark(v, ps[i])}">${v}</span></div>`)
          .join("");
        return `<div class="row"><div class="name">${p.name}</div>${cells}<div class="cell sum">${sum}</div></div>`;
      })
      .join("");
    return `<section class="card" aria-label="${label} 스코어카드">
      <div class="head"><div class="name">${label === "OUT" ? "전반 (OUT)" : "후반 (IN)"}</div>${holes
        .map((h) => `<div class="cell">${h}</div>`)
        .join("")}<div class="cell sum">합</div></div>
      <div class="row par"><div class="name">파</div>${ps
        .map((p) => `<div class="cell">${p}</div>`)
        .join("")}<div class="cell sum">${parSum}</div></div>
      ${rows}
    </section>`;
  };

  return `<!doctype html><html><head><meta charset="utf-8"><style>
  *{box-sizing:border-box}body{margin:0;width:390px;height:900px;background:${C.bg};font-family:system-ui,sans-serif;color:${C.ink};display:flex;flex-direction:column}
  header{display:flex;align-items:center;justify-content:space-between;padding:10px 8px;background:${C.surface};border-bottom:1px solid ${C.line}}
  header b{font-size:16px}.edit{color:${C.brandText};font-weight:600;font-size:14px;background:none;border:0}
  main{flex:1;overflow:hidden;padding:8px 16px 16px;display:flex;flex-direction:column;gap:14px}
  .summary{background:${C.surface};border:1px solid ${C.line};border-radius:20px;padding:18px;box-shadow:0 8px 20px rgba(22,33,28,.12)}
  .meta{display:flex;justify-content:space-between;align-items:center}
  .section{font-size:12px;letter-spacing:.08em;font-weight:600;color:${C.lineStrong}}
  .pill{font-size:12px;font-weight:600;color:${C.success};background:${C.brandSoft};padding:3px 9px;border-radius:999px}
  h1{margin:8px 0 2px;font-size:20px;font-weight:800;letter-spacing:-.02em}
  .sub{margin:0;font-size:13px;color:${C.inkMuted}}
  .score-row{display:flex;align-items:flex-end;gap:18px;margin-top:16px}
  .big{font-size:44px;font-weight:700;line-height:1;font-variant-numeric:tabular-nums}
  .vs{font-size:18px;color:${C.inkMuted};font-weight:600;margin-left:6px}
  .stats{display:flex;gap:14px;margin-bottom:4px;font-size:13px}.stats b{font-variant-numeric:tabular-nums}
  .card{background:${C.surface};border:1px solid ${C.line};border-radius:18px;padding:10px}
  .head,.row{display:grid;grid-template-columns:54px repeat(9,minmax(0,1fr)) 38px}
  .head{background:${C.surfaceAlt};border-radius:10px}
  .cell{height:34px;display:flex;align-items:center;justify-content:center;font-variant-numeric:tabular-nums;font-size:12px}
  .name{display:flex;align-items:center;padding-left:8px;font-size:12px;font-weight:700;overflow:hidden;white-space:nowrap}
  .row{border-bottom:1px solid ${C.lineSoft}}.row:last-child{border-bottom:0}
  .par .cell,.par .name{color:${C.lineStrong};font-weight:500}.sum{font-weight:700}
  .legend{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:12px;color:${C.inkMuted};padding:0 4px}
  .legend span{display:flex;align-items:center;gap:5px}
  .sw{width:14px;height:14px;box-sizing:border-box}
  .tot{background:${C.surface};border:1px solid ${C.line};border-radius:18px;padding:14px 16px;display:flex;justify-content:space-between;align-items:center;font-size:14px}
  .tot b{font-variant-numeric:tabular-nums}
  .btn{all:unset;cursor:pointer;text-align:center;height:50px;border-radius:14px;border:1px solid #d7d1c4;background:#fff;font-weight:700;font-size:15px;color:${C.brandText}}
  .hint{margin:-6px 0 0;font-size:12px;color:${C.lineStrong};text-align:center}
</style></head><body>
  <header><span>←</span><b>경기 상세</b><button class="edit">수정</button></header>
  <main>
    <section class="summary" aria-label="라운드 요약">
      <div class="meta"><span class="section">필드 · 12월 20일 (일)</span><span class="pill">확정</span></div>
      <h1>세종레이캐슬</h1>
      <p class="sub">세종레이캐슬 · 18홀 · 파 72</p>
      <div class="score-row">
        <div><div style="font-size:12px;color:${C.inkMuted}">나</div><div class="big">83<span class="vs">+11</span></div></div>
        <div class="stats"><span>버디 <b>1</b></span><span>파 <b>7</b></span><span>보기 <b>8</b></span><span>더블+ <b>2</b></span></div>
      </div>
    </section>
    ${half(0, "OUT")}
    ${half(9, "IN")}
    <div class="legend" aria-label="기호 설명">
      <span><i class="sw" style="border-radius:50%;border:1.5px solid ${C.brand}"></i>버디</span>
      <span><i class="sw" style="border-radius:50%;border:1.5px solid ${C.brand};box-shadow:0 0 0 2px #fff,0 0 0 3.5px ${C.brand}"></i>이글</span>
      <span><i class="sw" style="border:1.5px solid ${C.accent}"></i>보기</span>
      <span><i class="sw" style="background:${C.scoreDouble}"></i>더블 이상</span>
    </div>
    <section class="tot" aria-label="합계"><span style="font-weight:700">합계</span>
      <div style="display:flex;gap:16px"><span>나 <b>83</b></span><span>박정훈 <b>76</b></span><span>김도윤 <b>87</b></span></div>
    </section>
    <button class="btn">스코어카드 수정</button>
    <p class="hint">확정 뒤 수정은 운영진만 · 사유와 함께 이력이 남아요</p>
  </main>
</body></html>`;
}

function compareHtml({ title, leftLabel, leftSrc, rightLabel, rightHtml }) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    body{margin:0;background:${C.bg};font-family:sans-serif;color:${C.ink}}
    h1{font-size:18px;margin:12px 16px}
    .row{display:flex;gap:16px;padding:0 16px 16px}
    .col{width:390px}
    .col p{margin:0 0 6px;font-size:14px;color:${C.inkMuted}}
    .frame{width:390px;height:900px;background:#fff;overflow:hidden;border:1px solid ${C.line}}
    .frame img{width:390px;display:block}
  </style></head><body>
    <h1>${title}</h1>
    <div class="row">
      <div class="col"><p>${leftLabel}</p><div class="frame">${leftSrc}</div></div>
      <div class="col"><p>${rightLabel}</p><div class="frame">${rightHtml}</div></div>
    </div>
  </body></html>`;
}

async function main() {
  mkdirSync(compareDir, { recursive: true });
  mkdirSync(screensDir, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage();

  const mockup = join(refreshDir, "Scorecard.png");
  if (!existsSync(mockup)) {
    console.error("missing", mockup);
    process.exit(1);
  }

  await page.setViewportSize({ width: 390, height: 900 });
  await page.setContent(scorecardPreview());
  const implPath = join(screensDir, "SCR-204-t213-preview.png");
  await page.screenshot({ path: implPath });

  const capture = join(screensDir, "SCR-204.png");
  const rightFile = existsSync(capture) ? capture : implPath;
  const rightLabel = existsSync(capture)
    ? "구현 SCR-204.png"
    : "구현 미리보기 (라이트 · T-213)";

  await page.setViewportSize({ width: 828, height: 980 });
  await page.setContent(
    compareHtml({
      title: "SCR-204 골프 스코어카드 · T-213 리프레시",
      leftLabel: "refresh/Scorecard",
      leftSrc: `<img src="${dataUrl(mockup)}" />`,
      rightLabel,
      rightHtml: `<img src="${dataUrl(rightFile)}" />`,
    }),
  );
  const out = join(compareDir, "SCR-204-refresh.png");
  await page.screenshot({ path: out, fullPage: true });
  await page.screenshot({ path: join(compareDir, "SCR-204.png"), fullPage: true });
  // refresh 원본도 compare에 복사해 나란히 참조
  console.log("wrote", out);

  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

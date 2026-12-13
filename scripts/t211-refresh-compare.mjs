/**
 * T-211: 리프레시 목업(Main·EventDetail)과 구현 캡처를 나란히 합성.
 * 화면 캡처가 없으면 정적 HTML 구현 미리보기를 오른쪽에 둔다.
 *
 *   node scripts/t211-refresh-compare.mjs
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
  warning: "#9a3f1c",
  success: "#1f7a55",
};

function dataUrl(file) {
  return `data:image/png;base64,${readFileSync(file).toString("base64")}`;
}

function homePreview() {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  *{box-sizing:border-box}body{margin:0;width:390px;height:844px;background:${C.bg};font-family:system-ui,sans-serif;color:${C.ink};display:flex;flex-direction:column}
  .pad{padding:16px;display:flex;flex-direction:column;gap:14px;flex:1}
  .section{font-size:12px;letter-spacing:.14em;font-weight:600;color:${C.inkMuted};text-transform:uppercase}
  .hero{background:${C.brand};color:${C.bg};border-radius:24px;padding:20px;box-shadow:0 8px 20px rgba(22,33,28,.12)}
  .hero .section{color:${C.brandSoft}}
  .pill{font-size:12px;font-weight:600;background:${C.brandSoft};color:${C.brandText};padding:4px 10px;border-radius:999px}
  .btn{height:48px;border-radius:14px;border:0;font-weight:700;font-size:15px}
  .inv{background:${C.bg};color:${C.brandText}}.ob{background:transparent;border:1px solid ${C.brandSoft};color:${C.bg}}
  .card{background:${C.surface};border:1px solid ${C.line};border-radius:18px;padding:14px 16px}
  .badge{font-size:11px;font-weight:700;color:${C.accent};border:1px solid ${C.accent};border-radius:6px;padding:2px 6px}
  .row{display:flex;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid ${C.lineSoft};font-size:15px}
  .row:last-child{border-bottom:0}.rank1{color:${C.accent};font-weight:700;width:18px}
  .stats{display:flex;gap:10px}.stats>div{flex:1;background:${C.surface};border:1px solid ${C.line};border-radius:16px;padding:12px 14px}
  .num{font-variant-numeric:tabular-nums;font-weight:700;font-size:22px}
  h1{margin:12px 0 4px;font-size:24px}p{margin:0;font-size:14px;color:${C.brandSoft}}
</style></head><body><div class="pad">
  <div class="hero" aria-label="다음 일정">
    <div style="display:flex;justify-content:space-between;align-items:center"><span class="section">NEXT ROUND</span><span class="pill">마감까지 1일</span></div>
    <h1>12월 월례회</h1>
    <p>12월 20일 (일) · 07:30 티오프 · 세종레이캐슬</p>
    <div style="margin-top:16px;font-size:13px;color:${C.brandSoft}"><b style="color:${C.bg}" class="num">12</b> / 16명 참석</div>
    <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;margin-top:16px">
      <button class="btn inv">참석</button><button class="btn ob">불참</button><button class="btn ob">미정</button>
    </div>
  </div>
  <div class="card" style="display:flex;gap:12px;align-items:flex-start">
    <span class="badge">공지</span>
    <div><div style="font-weight:700;font-size:15px">12월 월례회 조편성 안내</div>
    <div style="font-size:13px;color:${C.inkMuted}">조편성은 금요일 저녁에 확정돼요</div></div>
  </div>
  <div class="card" style="padding-bottom:6px">
    <div style="display:flex;justify-content:space-between;margin-bottom:6px">
      <span class="section" style="text-transform:none;letter-spacing:.08em">2026 시즌 · 필드 핸디</span>
      <span style="color:${C.brandText};font-size:13px;font-weight:600">전체 보기</span>
    </div>
    <div class="row"><span class="rank1">1</span><span style="flex:1;font-weight:600">박정훈</span><span class="num" style="font-size:15px">8.4</span></div>
    <div class="row"><span style="width:18px;color:${C.inkMuted};font-weight:700">2</span><span style="flex:1;font-weight:600">이성민</span><span class="num" style="font-size:15px">10.1</span></div>
    <div class="row"><span style="width:18px;color:${C.inkMuted};font-weight:700">3</span><span style="flex:1;font-weight:600">김도윤</span><span class="num" style="font-size:15px">11.7</span></div>
  </div>
  <div class="stats" aria-label="내 기록">
    <div><div style="font-size:12px;color:${C.inkMuted}">내 핸디</div><div class="num">14.2 <span style="font-size:12px;color:${C.success}">▼ 0.6</span></div></div>
    <div><div style="font-size:12px;color:${C.inkMuted}">베스트</div><div class="num">81 <span style="font-size:12px;color:${C.inkMuted};font-weight:500">11월</span></div></div>
  </div>
</div></body></html>`;
}

function eventPreview() {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  *{box-sizing:border-box}body{margin:0;width:390px;height:844px;background:${C.bg};font-family:system-ui,sans-serif;color:${C.ink};display:flex;flex-direction:column}
  .main{flex:1;padding:0 20px 16px;display:flex;flex-direction:column;gap:16px}
  .kind{font-size:11px;letter-spacing:.14em;font-weight:600;color:${C.accent}}
  h1{margin:6px 0 0;font-size:28px;font-weight:800;letter-spacing:-.03em}
  .card{background:${C.surface};border:1px solid ${C.line};border-radius:18px}
  .info{padding:14px 16px;border-bottom:1px solid ${C.lineSoft};display:flex;gap:14px;align-items:center;font-size:15px;font-weight:600}
  .info:last-child{border-bottom:0}.warn{color:${C.warning}}
  .att{padding:16px}.grid{display:grid;grid-template-columns:repeat(6,1fr);gap:10px 6px;margin-top:14px}
  .av{width:38px;height:38px;border-radius:50%;background:${C.surfaceAlt};display:flex;align-items:center;justify-content:center;font-weight:700;font-size:13px;margin:0 auto}
  .tools{display:grid;grid-template-columns:1fr 1fr}
  .tools a{padding:14px 16px;border-right:1px solid ${C.lineSoft};border-bottom:1px solid ${C.lineSoft};font-size:14px;font-weight:600;color:${C.ink};text-decoration:none}
  .tools a:nth-child(2n){border-right:0}.tools a:nth-child(n+3){border-bottom:0}
  footer{background:${C.surface};border-top:1px solid ${C.line};padding:12px 16px 22px;display:flex;flex-direction:column;gap:10px}
  .xp{font-size:13px;font-weight:600;color:${C.success}}.xp b{color:${C.accent};font-variant-numeric:tabular-nums}
  .btns{display:grid;grid-template-columns:1.3fr 1fr 1fr;gap:8px}
  .btns button{height:52px;border-radius:14px;font-weight:700;font-size:16px}
  .pri{background:${C.brand};color:#fff;border:0}.sec{background:#fff;border:1px solid #d7d1c4}
  .bar{height:6px;border-radius:3px;background:${C.lineSoft};margin:12px 0 0;overflow:hidden}
  .bar>div{width:75%;height:100%;background:${C.brand}}
</style></head><body>
  <div style="padding:10px 8px;display:flex;justify-content:space-between"><span>←</span><span>↗</span></div>
  <div class="main">
    <div><div class="kind">월례회</div><h1>12월 월례회</h1></div>
    <div class="card" aria-label="일정 정보">
      <div class="info">📅 12월 20일 (일) 07:30 – 13:00</div>
      <div class="info">📍 세종레이캐슬 <span style="margin-left:auto;color:${C.brandText};font-size:13px">지도</span></div>
      <div class="info warn">⏰ 응답 마감 12월 19일 (토) 오후 6시</div>
    </div>
    <div class="card att" aria-label="참석 현황">
      <div style="display:flex;justify-content:space-between"><span style="font-weight:700">참석 <span style="font-size:22px;font-variant-numeric:tabular-nums">12</span><span style="color:${C.lineStrong};font-weight:500"> / 16명</span></span>
      <span style="font-size:13px;color:${C.inkMuted}">미정 3 · 불참 5</span></div>
      <div class="bar" role="progressbar"><div></div></div>
      <div class="grid">${["민","성","정","도","현","지","태","준","상","영","동","재"].map((n)=>`<div><div class="av">${n}</div><div style="font-size:11px;color:${C.inkMuted};text-align:center;margin-top:4px">${n}</div></div>`).join("")}</div>
    </div>
    <div class="card tools" aria-label="월례회 도구">
      <a href="#">조편성 보기</a><a href="#">대회 핸디</a><a href="#">성적 입력</a><a href="#">시상</a>
    </div>
  </div>
  <footer>
    <div class="xp">✓ 참석으로 응답했어요 · <b>+5 XP</b></div>
    <div class="btns"><button class="pri">참석</button><button class="sec">불참</button><button class="sec">미정</button></div>
  </footer>
</body></html>`;
}

function compareHtml({ title, leftLabel, leftSrc, rightLabel, rightHtml }) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    body{margin:0;background:${C.bg};font-family:sans-serif;color:${C.ink}}
    h1{font-size:18px;margin:12px 16px}
    .row{display:flex;gap:16px;padding:0 16px 16px}
    .col{width:390px}
    .col p{margin:0 0 6px;font-size:14px;color:${C.inkMuted}}
    .frame{width:390px;height:844px;background:#fff;overflow:hidden;border:1px solid ${C.line}}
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

  const pairs = [
    { name: "SCR-101", title: "클럽 홈", mockup: "Main", capture: "SCR-101.png", preview: homePreview },
    {
      name: "SCR-102",
      title: "일정 상세",
      mockup: "EventDetail",
      capture: "SCR-102.png",
      preview: eventPreview,
    },
  ];

  for (const pair of pairs) {
    const mockup = join(refreshDir, `${pair.mockup}.png`);
    if (!existsSync(mockup)) {
      console.warn("skip missing", mockup);
      continue;
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.setContent(pair.preview());
    const implPath = join(screensDir, `${pair.name}-t211-preview.png`);
    await page.screenshot({ path: implPath });

    const capture = join(screensDir, pair.capture);
    const rightFile = existsSync(capture) ? capture : implPath;
    const rightLabel = existsSync(capture)
      ? `구현 ${pair.capture}`
      : "구현 미리보기 (라이트 · T-211)";

    await page.setViewportSize({ width: 828, height: 920 });
    await page.setContent(
      compareHtml({
        title: `${pair.name} ${pair.title} · T-211 리프레시`,
        leftLabel: `refresh/${pair.mockup}`,
        leftSrc: `<img src="${dataUrl(mockup)}" />`,
        rightLabel,
        rightHtml: `<img src="${dataUrl(rightFile)}" />`,
      }),
    );
    const out = join(compareDir, `${pair.name}-refresh.png`);
    await page.screenshot({ path: out, fullPage: true });
    await page.screenshot({ path: join(compareDir, `${pair.name}.png`), fullPage: true });
    console.log("wrote", out);
  }

  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

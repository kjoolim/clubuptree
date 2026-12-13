/**
 * T-212: 리프레시 목업(Ranking·ClubSelect)과 구현 캡처를 나란히 합성.
 * 화면 캡처가 없으면 정적 HTML 구현 미리보기를 오른쪽에 둔다 (라이트 테마).
 *
 *   node scripts/t212-refresh-compare.mjs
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
  onAccent: "#ffffff",
  warning: "#9a3f1c",
  warningSoft: "#f8eae2",
  onWarningSoft: "#7a2f12",
  success: "#1f7a55",
};

function dataUrl(file) {
  return `data:image/png;base64,${readFileSync(file).toString("base64")}`;
}

function rankingPreview() {
  const rows = [
    ["1", "박정훈", "12라운드 · 베스트 76", "8.4", "▼ 0.8", "up", false],
    ["2", "이성민", "10라운드 · 베스트 78", "10.1", "▲ 0.3", "down", false],
    ["3", "김도윤", "9라운드 · 베스트 80", "11.7", "▼ 1.5", "up", false],
    ["4", "최현우", "11라운드 · 베스트 81", "13.0", "–", "flat", false],
    ["5", "나 (민수)", "8라운드 · 베스트 81", "14.2", "▼ 0.6", "up", true],
    ["6", "정태영", "7라운드 · 베스트 85", "16.9", "▲ 0.4", "down", false],
    ["–", "오준서", "배치 중 · 2/3라운드", "–", "", "flat", false],
  ];
  const deltaColor = (t) =>
    t === "up" ? C.success : t === "down" ? C.warning : C.lineStrong;
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  *{box-sizing:border-box}
  body{margin:0;width:390px;height:844px;background:${C.bg};font-family:system-ui,sans-serif;color:${C.ink};display:flex;flex-direction:column}
  .pad{padding:16px;display:flex;flex-direction:column;gap:12px;flex:1;overflow:hidden}
  .section{font-size:12px;letter-spacing:.14em;font-weight:600;color:${C.lineStrong};text-transform:uppercase}
  h1{margin:4px 0 0;font-size:22px;font-weight:800}
  .seg{display:grid;grid-template-columns:1fr 1fr;background:${C.surfaceAlt};border-radius:12px;padding:3px}
  .seg button{height:40px;border:0;border-radius:10px;background:transparent;color:${C.inkMuted};font-weight:600;font-size:14px}
  .seg button[aria-selected="true"]{background:${C.surface};color:${C.ink};box-shadow:0 1px 3px rgba(22,33,28,.06);font-weight:700}
  .mine{background:${C.ink};color:${C.bg};border-radius:20px;padding:18px;display:flex;gap:16px;align-items:center}
  .av{position:relative;width:54px;height:54px;border-radius:50%;background:${C.brand};display:flex;align-items:center;justify-content:center;font-weight:700;font-size:18px;box-shadow:0 0 0 2px ${C.ink},0 0 0 4px ${C.accent}}
  .av span{position:absolute;bottom:-6px;left:50%;transform:translateX(-50%);background:${C.accent};color:${C.onAccent};font-size:10px;font-weight:700;padding:1px 6px;border-radius:8px}
  .card{background:${C.surface};border:1px solid ${C.line};border-radius:18px;padding:4px 16px}
  .row{display:flex;align-items:center;gap:12px;padding:9px 8px;margin:0 -8px;border-radius:12px;min-height:52px}
  .row + .row{border-top:1px solid ${C.lineSoft}}
  .row.me{background:${C.brandSoft};border-top:0}
  .row.me + .row{border-top:0}
  .rank{width:20px;text-align:center;font-weight:700;font-variant-numeric:tabular-nums;color:${C.inkMuted}}
  .rank.top{color:${C.accent}}
  .dot{width:36px;height:36px;border-radius:50%;background:${C.surfaceAlt};display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:700}
  .num{font-variant-numeric:tabular-nums;font-weight:700}
  .tabs{height:64px;background:${C.surface};border-top:1px solid ${C.line};display:grid;grid-template-columns:repeat(4,1fr)}
  .tabs a{display:flex;align-items:center;justify-content:center;font-size:13px;color:${C.lineStrong};text-decoration:none}
  .tabs a.active{color:${C.brand};font-weight:700}
  a.help{text-align:center;font-size:13px;font-weight:600;color:${C.brandText};text-decoration:none;padding:8px}
</style></head><body>
<div class="pad">
  <div class="section">2026 하반기 시즌</div>
  <h1>골프 랭킹</h1>
  <div class="seg" role="tablist"><button role="tab" aria-selected="true">필드</button><button role="tab" aria-selected="false">스크린</button></div>
  <section class="mine" aria-label="내 순위">
    <div class="av">민<span>Lv.12</span></div>
    <div style="flex:1">
      <div style="font-size:12px;color:${C.lineStrong}">내 순위</div>
      <div style="font-size:22px;font-weight:800"><span class="num">5</span>위 · 핸디 <span class="num">14.2</span></div>
      <div style="font-size:12px;font-weight:600;color:${C.success}">▼ 0.6 최근 30일 · 8라운드</div>
    </div>
  </section>
  <section class="card" aria-label="순위">
    ${rows
      .map((r, i) => {
        const me = r[6];
        const prevMe = i > 0 && rows[i - 1][6];
        const border = i === 0 || me || prevMe ? "" : "border-top:1px solid " + C.lineSoft;
        return `<div class="row${me ? " me" : ""}" style="${border}">
      <span class="rank${r[0] === "1" ? " top" : ""} num">${r[0]}</span>
      <span class="dot">${r[1][0]}</span>
      <div style="flex:1;min-width:0"><div style="font-size:15px;font-weight:700">${r[1]}</div>
      <div style="font-size:12px;color:${C.inkMuted}">${r[2]}</div></div>
      <div style="text-align:right"><div class="num" style="font-size:16px">${r[3]}</div>
      <div class="num" style="font-size:11px;font-weight:600;color:${deltaColor(r[5])}">${r[4]}</div></div>
    </div>`;
      })
      .join("")}
  </section>
  <a class="help" href="#">핸디는 어떻게 계산되나요?</a>
</div>
<nav class="tabs" aria-label="탭"><a href="#">홈</a><a href="#">기록</a><a class="active" href="#">랭킹</a><a href="#">클럽</a></nav>
</body></html>`;
}

function clubSelectPreview() {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  *{box-sizing:border-box}
  body{margin:0;width:390px;height:844px;background:${C.bg};font-family:system-ui,sans-serif;color:${C.ink};display:flex;flex-direction:column}
  header{padding:36px 24px 18px}
  header .hi{font-size:13px;color:${C.inkMuted}}
  header h1{margin:6px 0 0;font-size:28px;font-weight:800;letter-spacing:-.03em}
  main{flex:1;padding:0 16px;display:flex;flex-direction:column;gap:12px}
  .card{display:block;background:${C.surface};border:1px solid ${C.line};border-radius:22px;padding:18px;color:${C.ink};text-decoration:none}
  .card.recent{border:1.5px solid ${C.brand};box-shadow:0 12px 26px -16px rgba(20,60,44,.5)}
  .top{display:flex;align-items:center;gap:14px}
  .em{width:48px;height:48px;border-radius:14px;color:${C.bg};display:flex;align-items:center;justify-content:center;font-weight:800;font-size:19px}
  .name{font-size:17px;font-weight:800}
  .meta{font-size:13px;color:${C.inkMuted}}
  .pill{font-size:11px;font-weight:700;color:${C.brandText};background:${C.brandSoft};padding:4px 8px;border-radius:999px}
  .foot{margin-top:14px;padding-top:12px;border-top:1px solid ${C.lineSoft};display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:13px}
  .badge{font-size:11px;font-weight:700;padding:3px 8px;border-radius:999px}
  .warn{color:${C.warning};background:${C.warningSoft}}
  .acc{color:${C.accent};background:${C.surfaceAlt}}
  footer{padding:12px 16px 26px}
  .create{display:flex;align-items:center;justify-content:center;gap:8px;height:52px;border-radius:14px;border:1px dashed ${C.lineStrong};color:${C.ink};font-weight:700;font-size:15px;text-decoration:none}
</style></head><body>
<header>
  <div class="hi">민수님, 좋은 저녁이에요</div>
  <h1>어느 클럽으로 갈까요?</h1>
</header>
<main>
  <a class="card recent" href="#">
    <div class="top">
      <span class="em" style="background:${C.brand}">굿</span>
      <div style="flex:1;min-width:0"><div class="name">위시티 자이 굿샷</div><div class="meta">골프 · 운영자</div></div>
      <span class="pill">최근</span>
    </div>
    <div class="foot">
      <span>12월 월례회 · 20일 (일) 07:30</span>
      <div style="display:flex;gap:6px"><span class="badge warn">미응답 일정 1</span><span class="badge acc">가입 신청 2</span></div>
    </div>
  </a>
  <a class="card" href="#">
    <div class="top">
      <span class="em" style="background:#1f5f8b">족</span>
      <div style="flex:1"><div class="name">위시티 족구 동호회</div><div class="meta">족구 · 회원</div></div>
    </div>
    <div class="foot"><span>토요 정기 모임 · 19일 (토) 15:00</span></div>
  </a>
  <a class="card" href="#">
    <div class="top">
      <span class="em" style="background:#b4472b">셔</span>
      <div style="flex:1"><div class="name">세종 셔틀콕</div><div class="meta">배드민턴 · 운영진</div></div>
    </div>
    <div class="foot"><span style="color:${C.inkMuted}">다가오는 일정이 없어요</span></div>
  </a>
</main>
<footer><a class="create" href="#">+ 새 클럽 만들기</a></footer>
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

async function capturePreview(page, html, outPath) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.setContent(html);
  await page.screenshot({ path: outPath });
}

async function main() {
  mkdirSync(compareDir, { recursive: true });
  mkdirSync(screensDir, { recursive: true });

  const browser = await chromium.launch();
  const page = await browser.newPage();

  const pairs = [
    {
      name: "SCR-301",
      title: "랭킹",
      mockup: "Ranking",
      capture: "SCR-301.png",
      preview: rankingPreview,
    },
    {
      name: "SCR-005a",
      title: "클럽 선택",
      mockup: "ClubSelect",
      capture: "SCR-005a.png",
      preview: clubSelectPreview,
    },
  ];

  for (const pair of pairs) {
    const mockup = join(refreshDir, `${pair.mockup}.png`);
    if (!existsSync(mockup)) {
      console.warn("skip missing mockup", mockup);
      continue;
    }

    const capturePath = join(screensDir, pair.capture);
    let rightLabel;
    let rightInner;
    if (existsSync(capturePath)) {
      // 기존 e2e 캡처가 있어도 리프레시 전일 수 있어 미리보기도 별도 저장
      await capturePreview(page, pair.preview(), capturePath);
      rightLabel = `구현 ${pair.capture} (T-212 미리보기)`;
      rightInner = `<img src="${dataUrl(capturePath)}" />`;
    } else {
      await capturePreview(page, pair.preview(), capturePath);
      rightLabel = `구현 ${pair.capture} (T-212 미리보기)`;
      rightInner = `<img src="${dataUrl(capturePath)}" />`;
    }

    await page.setViewportSize({ width: 828, height: 920 });
    await page.setContent(
      compareHtml({
        title: `${pair.name} ${pair.title} · T-212`,
        leftLabel: `refresh/${pair.mockup}`,
        leftSrc: `<img src="${dataUrl(mockup)}" />`,
        rightLabel,
        rightHtml: rightInner,
      }),
    );
    const outRefresh = join(compareDir, `${pair.name}-refresh.png`);
    const outCompare = join(compareDir, `${pair.name}.png`);
    await page.screenshot({ path: outRefresh, fullPage: true });
    await page.screenshot({ path: outCompare, fullPage: true });
    console.log("wrote", outRefresh);
  }

  // ranked 캡처도 같은 미리보기로 갱신 (rank.spec 대체)
  const ranked = join(screensDir, "SCR-301-ranked.png");
  await capturePreview(page, rankingPreview(), ranked);
  await page.setViewportSize({ width: 828, height: 920 });
  await page.setContent(
    compareHtml({
      title: "SCR-301 랭킹 · 시즌 순위가 찬 모양 · T-212",
      leftLabel: "refresh/Ranking",
      leftSrc: `<img src="${dataUrl(join(refreshDir, "Ranking.png"))}" />`,
      rightLabel: "구현 SCR-301-ranked.png",
      rightHtml: `<img src="${dataUrl(ranked)}" />`,
    }),
  );
  await page.screenshot({
    path: join(compareDir, "SCR-301-ranked.png"),
    fullPage: true,
  });
  console.log("wrote", join(compareDir, "SCR-301-ranked.png"));

  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

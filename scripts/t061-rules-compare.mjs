/**
 * T-061: 규칙 검색(SCR-411)·상세(SCR-412) 라이트 테마 비교 캡처.
 * 목업 Rules.png와 M14 토큰 구현 미리보기를 나란히 둔다.
 *
 *   node scripts/t061-rules-compare.mjs
 */
import { mkdirSync, existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const mockupDir = join(root, "docs/design/mockups/png");
const screensDir = join(root, "artifacts/screens");
const compareDir = join(screensDir, "compare");

const C = {
  bg: "#f7f5f0",
  surface: "#ffffff",
  surfaceAlt: "#f2eee5",
  ink: "#16211c",
  inkMuted: "#5f675f",
  line: "#e6e1d6",
  lineStrong: "#7a8079",
  brand: "#1f5c45",
  brandSoft: "#e7f1ea",
  brandText: "#1f5c45",
  warningSoft: "#f8eae2",
  onWarningSoft: "#7a2f12",
};

function dataUrl(file) {
  return `data:image/png;base64,${readFileSync(file).toString("base64")}`;
}

function rulesSearchPreview() {
  return `<div class="phone" style="background:${C.bg};color:${C.ink};font-family:Pretendard,system-ui,sans-serif">
  <header style="display:flex;align-items:center;gap:4px;padding:8px;background:${C.surface};border-bottom:1px solid ${C.line}">
    <div style="width:48px;height:48px;display:flex;align-items:center;justify-content:center;font-size:22px">‹</div>
    <div style="flex:1">
      <div style="font-size:17px;font-weight:600;line-height:24px">규칙</div>
      <div style="font-size:13px;color:${C.inkMuted};line-height:18px">위시티 자이 굿샷 · 골프</div>
    </div>
  </header>
  <div style="padding:0 16px 12px;background:${C.surface};border-bottom:1px solid ${C.line}">
    <div style="display:flex;align-items:center;gap:8px;height:52px;padding:0 12px;border:1.5px solid ${C.brand};border-radius:14px">
      <span style="color:${C.inkMuted}">⌕</span>
      <div style="flex:1;font-size:17px">오비</div>
      <span style="color:${C.inkMuted}">✕</span>
    </div>
    <div style="margin-top:8px;font-size:14px;color:${C.inkMuted}">'오비'를 <b style="color:${C.ink}">OB(아웃 오브 바운즈)</b>로 찾았어요</div>
    <div style="margin-top:12px;display:flex;gap:8px">
      <span style="height:40px;padding:0 16px;border-radius:999px;background:${C.ink};color:${C.surface};font-size:15px;font-weight:600;display:inline-flex;align-items:center">전체 3</span>
      <span style="height:40px;padding:0 16px;border-radius:999px;border:1.5px solid ${C.lineStrong};background:${C.surface};font-size:15px;font-weight:600;display:inline-flex;align-items:center">우리 클럽 1</span>
      <span style="height:40px;padding:0 16px;border-radius:999px;border:1.5px solid ${C.lineStrong};background:${C.surface};font-size:15px;font-weight:600;display:inline-flex;align-items:center">공식 2</span>
    </div>
  </div>
  <div style="padding:16px;display:flex;flex-direction:column;gap:12px">
    <div style="background:${C.surface};border:1px solid ${C.line};border-radius:18px;padding:16px;box-shadow:0 4px 16px rgba(22,33,28,.08)">
      <div style="display:flex;gap:6px;flex-wrap:wrap">
        <span style="padding:2px 10px;border-radius:999px;background:${C.brandSoft};color:${C.brandText};font-size:13px;font-weight:700">우리 클럽</span>
        <span style="padding:2px 10px;border-radius:999px;background:${C.warningSoft};color:${C.onWarningSoft};font-size:13px;font-weight:600">공식 규칙과 다르게 적용</span>
      </div>
      <div style="margin-top:8px;font-size:17px;font-weight:700;line-height:24px">OB 나면 특설티에서 4타째</div>
      <div style="margin-top:4px;font-size:16px;line-height:24px;color:${C.inkMuted}">월례회·필드 라운드에서 OB가 나면 다음 티샷은 해당 홀 특설티에서 4타째로 칩니다. 스크린은 기기 설정을 따릅니다.</div>
      <div style="margin-top:8px;font-size:13px;color:${C.inkMuted}">적용: 필드 · 월례회 · 수정 11월 3일 총무</div>
    </div>
    <div style="background:${C.surface};border:1px solid ${C.line};border-radius:18px;padding:16px">
      <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
        <span style="padding:2px 10px;border-radius:8px;background:${C.surfaceAlt};color:${C.inkMuted};font-size:13px;font-weight:700">공식</span>
        <span style="font-size:13px;color:${C.inkMuted}">R&amp;A·USGA 골프 규칙 2023 · Rule 18.2</span>
      </div>
      <div style="margin-top:8px;font-size:17px;font-weight:700">아웃 오브 바운드(OB)</div>
      <div style="margin-top:4px;font-size:16px;line-height:24px;color:${C.inkMuted}">공이 OB이면 1벌타를 받고 직전에 친 곳에서 다시 칩니다(스트로크와 거리).</div>
      <div style="margin-top:8px;font-size:15px;font-weight:600;color:${C.brandText}">공식 원문 보기 ↗</div>
    </div>
    <div style="display:flex;align-items:center;gap:12px;min-height:52px;color:${C.brandText};font-size:16px;font-weight:600;opacity:.55">
      <span>📄</span> 우리 클럽 회칙 보기 · 준비 중
    </div>
  </div>
</div>`;
}

function ruleDetailPreview() {
  return `<div class="phone" style="background:${C.bg};color:${C.ink};font-family:Pretendard,system-ui,sans-serif">
  <header style="display:flex;align-items:center;gap:4px;padding:8px;background:${C.surface};border-bottom:1px solid ${C.line}">
    <div style="width:48px;height:48px;display:flex;align-items:center;justify-content:center;font-size:22px">‹</div>
    <div style="flex:1;font-size:17px;font-weight:600">아웃 오브 바운드(OB)</div>
  </header>
  <div style="padding:16px;display:flex;flex-direction:column;gap:16px">
    <span style="align-self:flex-start;padding:2px 10px;border-radius:8px;background:${C.surfaceAlt};color:${C.inkMuted};font-size:13px;font-weight:700">공식</span>
    <div style="font-size:13px;color:${C.inkMuted}">R&amp;A·USGA · 2023 · Rule 18.2</div>
    <div style="font-size:12px;letter-spacing:.14em;color:${C.inkMuted};font-weight:600">쉬운 요약</div>
    <div style="background:${C.surface};border:1px solid ${C.line};border-radius:18px;padding:16px;font-size:17px;line-height:26px">
      흰 말뚝이나 흰 선 밖은 아웃 오브 바운드다. 오비(OB)가 된 공은 그 홀에서 더 쓰지 않고, 친 곳으로 돌아가 1벌타 후 다시 친다.
    </div>
    <div style="background:${C.surface};border-radius:18px;border:1px solid ${C.line};overflow:hidden">
      <div style="min-height:52px;padding:12px 16px;display:flex;justify-content:space-between;border-bottom:1px solid #efebe2">
        <span style="font-weight:600">조항</span><span>Rule 18.2</span>
      </div>
      <div style="min-height:52px;padding:12px 16px;display:flex;justify-content:space-between">
        <span style="font-weight:600">규칙 버전</span><span>2023</span>
      </div>
    </div>
    <div style="min-height:48px;display:flex;align-items:center;color:${C.brandText};font-weight:600;font-size:16px">공식 원문 보기 ↗</div>
    <div style="font-size:12px;letter-spacing:.14em;color:${C.inkMuted};font-weight:600">우리 클럽에서 다르게 쓰는 규칙</div>
    <div style="background:${C.surface};border:1px solid ${C.line};border-radius:18px;padding:16px">
      <div style="display:flex;gap:6px;margin-bottom:8px">
        <span style="padding:2px 10px;border-radius:999px;background:${C.brandSoft};color:${C.brandText};font-size:13px;font-weight:700">우리 클럽</span>
        <span style="padding:2px 10px;border-radius:999px;background:${C.warningSoft};color:${C.onWarningSoft};font-size:13px;font-weight:600">공식 규칙과 다르게 적용</span>
      </div>
      <div style="font-size:17px;font-weight:600">OB 나면 특설티에서 4타째</div>
    </div>
  </div>
</div>`;
}

function compareHtml({ title, leftLabel, leftSrc, rightLabel, rightHtml }) {
  const left = leftSrc
    ? `<img src="${leftSrc}" alt="mockup" style="width:390px;display:block" />`
    : `<div style="height:100%;display:flex;align-items:center;justify-content:center;color:${C.inkMuted}">목업 없음</div>`;
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    body{margin:0;background:${C.bg};font-family:sans-serif;color:${C.ink}}
    h1{font-size:18px;margin:12px 16px}
    .row{display:flex;gap:16px;padding:0 16px 16px}
    .col{width:390px}
    .col p{margin:0 0 6px;font-size:14px;color:${C.inkMuted}}
    .frame{width:390px;height:844px;background:#fff;overflow:hidden;border:1px solid ${C.line}}
    .phone{width:390px;height:844px;overflow:hidden}
  </style></head><body>
    <h1>${title}</h1>
    <div class="row">
      <div class="col"><p>${leftLabel}</p><div class="frame">${left}</div></div>
      <div class="col"><p>${rightLabel}</p><div class="frame">${rightHtml}</div></div>
    </div>
  </body></html>`;
}

async function main() {
  mkdirSync(compareDir, { recursive: true });
  mkdirSync(screensDir, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 828, height: 920 } });

  const mockup = join(mockupDir, "Rules.png");
  const leftSrc = existsSync(mockup) ? dataUrl(mockup) : null;

  await page.setContent(
    compareHtml({
      title: "SCR-411 규칙 검색 · /rules",
      leftLabel: "목업 Rules",
      leftSrc,
      rightLabel: "구현 (M14 라이트)",
      rightHtml: rulesSearchPreview(),
    }),
  );
  await page.screenshot({ path: join(compareDir, "SCR-411.png"), fullPage: true });
  await page.screenshot({ path: join(screensDir, "SCR-411.png") });

  await page.setContent(
    compareHtml({
      title: "SCR-412 규칙 상세 · /rules/[id]",
      leftLabel: "목업 없음",
      leftSrc: null,
      rightLabel: "구현 (M14 라이트)",
      rightHtml: ruleDetailPreview(),
    }),
  );
  await page.screenshot({ path: join(compareDir, "SCR-412.png"), fullPage: true });
  await page.screenshot({ path: join(screensDir, "SCR-412.png") });

  await browser.close();
  console.log("wrote", join(compareDir, "SCR-411.png"));
  console.log("wrote", join(compareDir, "SCR-412.png"));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

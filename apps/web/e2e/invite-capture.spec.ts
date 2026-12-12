import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { expect, test } from "@playwright/test";

const repoRoot = resolve(__dirname, "../../..");
const compareDir = join(repoRoot, "artifacts/screens/compare");
const screensDir = join(repoRoot, "artifacts/screens");

function dataUrl(file: string) {
  return `data:image/png;base64,${readFileSync(file).toString("base64")}`;
}

/** 목업 Invite ↔ 구현 390×844 합성 (IMPLEMENTATION_GUIDE §6) */
test("WEB-02 목업 대조 캡처", async ({ page }) => {
  mkdirSync(screensDir, { recursive: true });
  mkdirSync(compareDir, { recursive: true });

  await page.setViewportSize({ width: 390, height: 844 });
  // Supabase 미설정 CI/로컬: 만료·오류 상태라도 착지 셸을 캡처. 데모 데이터는 아래 HTML 합성으로 목업 대조.
  await page.goto("/i/DEMO01");
  await expect(page.locator("body")).toBeVisible();

  const capture = join(screensDir, "WEB-02.png");
  await page.screenshot({ path: capture, fullPage: false });

  // 목업 구조 대조용: 데모 카드 정적 HTML (실제 RPC 없이도 영역 순서 확인)
  const demoHtml = `<!doctype html><html lang="ko"><head><meta charset="utf-8">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.min.css">
<style>
:root{--color-bg:#f6f8f6;--color-surface:#fff;--color-ink:#16211c;--color-ink-muted:#56645d;--color-brand:#1e7a4c;--color-on-brand:#fff;--color-brand-soft:#eaf2ec;--color-brand-text:#17663f;--color-line:#d5ddd8;--color-line-strong:#7e8e85;--color-warning-soft:#fff1d6;--color-on-warning-soft:#7a4300;--radius-pill:999px;--shadow-card:0 1px 3px rgba(22,33,28,.08)}
body{margin:0;font-family:Pretendard,sans-serif;background:var(--color-bg);color:var(--color-ink)}
.page{width:390px;height:844px;display:flex;flex-direction:column;box-sizing:border-box}
.banner{background:var(--color-warning-soft);color:var(--color-on-warning-soft);padding:12px 16px;display:flex;gap:10px;align-items:center;font-size:14px}
.brand{padding:20px 20px 0;display:flex;gap:8px;align-items:center;font-weight:800;font-size:18px}
.card{margin:20px;background:#fff;border-radius:24px;overflow:hidden;box-shadow:var(--shadow-card)}
.head{background:var(--color-brand);color:#fff;padding:24px 20px;display:flex;gap:14px;align-items:center}
.em{width:60px;height:60px;border-radius:999px;background:#fff;color:var(--color-brand);display:flex;align-items:center;justify-content:center;font-weight:800;font-size:22px}
.body{padding:20px;display:flex;flex-direction:column;gap:14px}
.chips{display:flex;gap:8px;flex-wrap:wrap;font-size:14px;color:var(--color-ink-muted)}
.chip{padding:6px 12px;border-radius:999px;background:var(--color-brand-soft)}
.next{border-top:1px solid var(--color-line);padding-top:14px}
.foot{margin-top:auto;padding:16px 20px 28px;background:#fff;box-shadow:0 -4px 16px rgba(22,33,28,.06);display:flex;flex-direction:column;gap:10px}
.kakao{height:56px;border-radius:14px;background:#fee500;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:17px}
.sec{height:48px;border-radius:14px;border:1px solid var(--color-line-strong);display:flex;align-items:center;justify-content:center;font-weight:700}
</style></head><body><div class="page">
<div class="banner" role="status"><span style="flex:1">카카오톡 안에서는 알림을 받을 수 없어요</span><strong>외부 브라우저로 열기</strong></div>
<div class="brand">🌲 ClubUpTree</div>
<div class="card"><div class="head"><div class="em">굿</div><div><div style="opacity:.9;font-size:14px">골프 · 스크린·필드</div><div style="font-weight:800;font-size:21px">위시티 자이 굿샷</div></div></div>
<div class="body"><p style="margin:0;font-size:18px;font-weight:700">클럽에 초대받았어요</p>
<div class="chips"><span class="chip">회원 24명</span><span class="chip">운영진 승인 후 가입</span></div>
<div class="next"><p style="margin:0;font-size:14px;color:var(--color-brand-text);font-weight:700">다음 일정</p>
<p style="margin:6px 0 0;font-size:17px;font-weight:700">12월 월례회 · 스크린</p>
<p style="margin:6px 0 0;font-size:14px;color:var(--color-ink-muted)">12월 20일 (토) 오전 7:00 · 장소</p></div></div></div>
<p style="margin:0 20px;font-size:15px;color:var(--color-ink-muted);line-height:1.6">가입하면 일정 참석 응답, 조편성 확인, 내 스코어·핸디 기록을 한곳에서 볼 수 있어요.</p>
<div class="foot"><div class="kakao">카카오로 시작하고 가입 신청</div><div class="sec">이미 회원이에요 · 앱에서 열기</div>
<p style="margin:0;text-align:center;font-size:13px;color:var(--color-ink-muted)">초대 링크는 12월 31일까지 쓸 수 있어요</p></div>
</div></body></html>`;

  const demoPage = await page.context().newPage();
  await demoPage.setViewportSize({ width: 390, height: 844 });
  await demoPage.setContent(demoHtml);
  const demoCapture = join(screensDir, "WEB-02-demo.png");
  await demoPage.screenshot({ path: demoCapture, fullPage: false });
  await demoPage.close();

  const mockup = join(repoRoot, "docs/design/mockups/png/Invite.png");
  const left = existsSync(mockup) ? `<img src="${dataUrl(mockup)}" />` : "목업 없음";
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    body{margin:0;background:#eaf2ec;font-family:sans-serif;color:#16211c}
    h1{font-size:18px;margin:12px 16px}
    .row{display:flex;gap:16px;padding:0 16px 16px;flex-wrap:wrap}
    .col{width:390px}
    .col p{margin:0 0 6px;font-size:14px;color:#56645d}
    .frame{width:390px;height:844px;background:#fff;overflow:hidden;border:1px solid #d5ddd8}
    .frame img{width:390px;display:block}
  </style></head><body>
    <h1>WEB-02 초대 착지</h1>
    <div class="row">
      <div class="col"><p>목업 Invite</p><div class="frame">${left}</div></div>
      <div class="col"><p>구현 데모(목업 구조)</p><div class="frame"><img src="${dataUrl(demoCapture)}" /></div></div>
      <div class="col"><p>라우트 /i/DEMO01 (RPC 없음→안내)</p><div class="frame"><img src="${dataUrl(capture)}" /></div></div>
    </div></body></html>`;

  const sheet = await page.context().newPage();
  await sheet.setViewportSize({ width: 1220, height: 920 });
  await sheet.setContent(html);
  await sheet.screenshot({ path: join(compareDir, "WEB-02.png"), fullPage: true });
  await sheet.close();

  writeFileSync(
    join(screensDir, "WEB-02.note.txt"),
    "compare/WEB-02.png: 목업 | 토큰 기반 데모 카드 | 실라우트(무키 시 만료 안내)\n",
  );
});

import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

import { expect, test, type Page } from "@playwright/test";

import { anonKey, demoEmail, navigateInApp, pickClub, signIn } from "./demo";
import { expectRsvpCardAndBarXp, rsvpBarAnswerButton, rsvpCard, rsvpChip } from "./rsvpDetail";

// T-021a 완료 기준 (docs/audits/2026-12-10-conformance-audit.md 3.3-4, SCR-102, FR-A05)
// 목업 EventDetail의 영역 순서·문구: 상단 바(공유) → 유형 칩·제목 → 정보 카드 → 참석 현황 → 하단 응답

const compareDir = join(resolve(__dirname, "../../.."), "artifacts/screens/compare");
const JOKGU_NEXT = "e0000000-0000-4000-8000-000000000011";
const GOLF_LAST_MONTHLY = "e0000000-0000-4000-8000-000000000002";
const JOKGU_CLUB = "위시티 족구";
const GOLF_CLUB = "위시티 자이 굿샷";

async function shot(page: Page, name: string) {
  mkdirSync(compareDir, { recursive: true });
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(compareDir, name) });
}

/** 화면 아래까지 한 장으로 (목업에 없는 영역 확인용) */
async function captureFull(page: Page, name: string) {
  const viewport = page.viewportSize()!;
  const hidden = await page.evaluate(() =>
    Math.max(
      0,
      ...Array.from(document.querySelectorAll<HTMLElement>("div"))
        .filter((el) => /(auto|scroll)/.test(getComputedStyle(el).overflowY))
        .map((el) => el.scrollHeight - el.clientHeight),
    ),
  );
  await page.setViewportSize({ width: viewport.width, height: viewport.height + hidden });
  await shot(page, name);
  await page.setViewportSize(viewport);
}

test.describe("일정 상세 (T-021a)", () => {
  test.describe.configure({ mode: "serial" });

  test.beforeAll(() => {
    if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
  });

  test("목업 순서대로 보이고, 참석 응답·카톡 공유가 된다", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await signIn(page);
    await pickClub(page, JOKGU_CLUB);
    await navigateInApp(page, `/event/${JOKGU_NEXT}`);

    await expect(page.getByRole("heading", { name: "일정", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "뒤로" })).toBeVisible();
    await expect(page.getByRole("button", { name: "카카오톡으로 공유" })).toBeVisible();
    await expect(page.getByText("정기 모임", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "목요 정기전" })).toBeVisible();
    // 데모 시드: "목요 정기전"은 실제 목요일, 응답 마감은 전날(수) 밤 9시
    await expect(page.getByText(/^\d+월 \d+일 \(목\) 오후 8:00 – 10:00$/)).toBeVisible();
    await expect(page.getByText("위시티 체육공원 2코트")).toBeVisible();
    await expect(page.getByRole("button", { name: "지도" })).toBeVisible();
    await expect(page.getByText(/^응답 마감 \d+월 \d+일 \(수\) 오후 9:00$/)).toBeVisible();
    await expect(page.getByText(/^진행자 /)).toBeVisible();
    await expect(page.getByRole("button", { name: "편짜기 하기" })).toBeVisible();
    // CLU-211: 상단 카드는 일정 정원을 '정원'으로 밝힌다. 클럽 회원 수와 헷갈리지 않게
    await expect(page.getByText("참석 8명 · 정원 12명", { exact: true })).toBeVisible();
    await expect(page.getByText(/\/ 12명/)).toHaveCount(0);
    // 운영진 회원별 참석 요약에도 '미정 1 · 불참 1'이 들어가므로 exact로 정보 카드만 잡는다 (CLU-210)
    await expect(page.getByText("미정 1 · 불참 1", { exact: true })).toBeVisible();
    await expect(page.getByRole("progressbar", { name: "참석 8명, 정원 12명" })).toBeVisible();
    // CLU-210·CLU-211: 운영진은 회원별 참석. 일반 회원 얼굴 격자와 라벨을 나눈다
    await expect(page.getByLabel("회원별 참석 (전체 11명)", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "회원별 참석 (전체 11명)", exact: true }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "참석 현황", exact: true })).toHaveCount(0);
    await expect(
      page.getByText("참석 8 · 대기 0 · 미정 1 · 불참 1 · 미응답 1 · 클럽 활성 회원 11명", {
        exact: true,
      }),
    ).toBeVisible();

    // 참석 여부 카드 → 참석 현황 → 하단 응답 → 탭 바 (CLU-163)
    await expect(rsvpCard(page)).toBeVisible();
    await expect(page.getByRole("tablist", { name: "하단 탭" })).toBeVisible();
    for (const name of ["홈", "기록", "랭킹", "클럽"]) {
      await expect(page.getByRole("tab", { name, exact: true })).toBeVisible();
    }
    // 본문 위→아래, 이어서 고정 응답 바 → 탭 (CLU-163). 고정 바 때문에 참석 현황은 스크롤 후 비교
    const top = async (locator: ReturnType<Page["getByText"]> | ReturnType<Page["getByRole"]>) =>
      (await locator.boundingBox())!.y;
    const titleEl = page.getByRole("heading", { name: "목요 정기전" });
    const deadlineEl = page.getByText(/^응답 마감 /);
    const goingEl = page.getByRole("progressbar", { name: "참석 8명, 정원 12명" });
    const answerEl = rsvpBarAnswerButton(page, "참석");
    const tabsEl = page.getByRole("tablist", { name: "하단 탭" });
    await titleEl.scrollIntoViewIfNeeded();
    expect(await top(titleEl)).toBeLessThan(await top(deadlineEl));
    await goingEl.scrollIntoViewIfNeeded();
    const going = await top(goingEl);
    const answer = await top(answerEl);
    const tabs = await top(tabsEl);
    expect(going).toBeLessThan(answer);
    expect(answer).toBeLessThan(tabs);
    // #181 EventRsvpRoster와 본문 참석 여부 카드가 390px에서 겹치지 않는지
    await page.setViewportSize({ width: 390, height: 844 });
    const card = rsvpCard(page);
    const rosterRegion = page.getByLabel("회원별 참석 (전체 11명)", { exact: true });
    await card.scrollIntoViewIfNeeded();
    const rsvpBox = (await card.boundingBox())!;
    const rosterBox = (await rosterRegion.boundingBox())!;
    expect(rsvpBox.y + rsvpBox.height).toBeLessThanOrEqual(rosterBox.y + 1);
    await shot(page, "SCR-102-rsvp-roster-390.png");
    await captureFull(page, "SCR-102-full.png");

    await rsvpBarAnswerButton(page, "참석").click();
    // PWA 첫 설치에서는 새 버전 배너가 없다. 첫 참석 직후 SCR-508이 하단 접기를 가린다 (FR-A17, FLOW-16)
    const later = page.getByRole("button", { name: "다음에", exact: true });
    await expect(later).toBeVisible({ timeout: 15_000 });
    await later.click();
    await expect(later).toHaveCount(0);
    await expectRsvpCardAndBarXp(page, "참석");
    await expect(page.getByText("참석 9명 · 정원 12명", { exact: true })).toBeVisible();
    await expect(page.getByRole("progressbar", { name: "참석 9명, 정원 12명" })).toBeVisible();
    // 고른 응답이 웹 DOM에도 나간다 (목업 EventDetail aria-pressed). 바 region만
    await expect(rsvpBarAnswerButton(page, "참석")).toHaveAttribute("aria-pressed", "true");
    await expect(rsvpBarAnswerButton(page, "불참")).toHaveAttribute("aria-pressed", "false");
    await page.getByRole("button", { name: "응답 바 접기" }).click();
    await expect(rsvpChip(page, "참석")).toBeVisible();
    await expect(page.getByRole("tablist", { name: "하단 탭" })).toBeVisible();
    await shot(page, "SCR-102-responded.png");

    // CLU-162: 명부 세그먼트로 다른 회원 응답을 대신 고른다 (이름 고정·정렬 변동에 안 묶임)
    const memberSegment = page.getByRole("tablist", { name: "정현우 참석·불참·미정" });
    await expect(memberSegment).toBeVisible();
    await memberSegment.getByRole("tab", { name: "불참" }).click();
    await expect(
      page
        .getByRole("tablist", { name: "정현우 참석·불참·미정" })
        .getByRole("tab", { name: "불참" }),
    ).toHaveAttribute("aria-selected", "true", { timeout: 15_000 });
    await expect(
      page
        .getByLabel("정현우 참석 여부", { exact: true })
        .getByText("운영자 입력", { exact: true }),
    ).toBeVisible({ timeout: 15_000 });
    await shot(page, "SCR-102-admin-rsvp.png");

    await page.getByRole("button", { name: "카카오톡으로 공유" }).click();
    await expect(page.getByText("글을 복사했어요. 단톡방에 붙여 넣으세요")).toBeVisible();
    const text = await page.evaluate(() => navigator.clipboard.readText());
    expect(text).toContain(`[${JOKGU_CLUB}] 목요 정기전`);
    // T-026: screens.sh가 EXPO_PUBLIC_WEB_URL=https://og.test 를 넣으면 `/e/{id}` OG 착지
    expect(text).toContain(`https://og.test/e/${JOKGU_NEXT}`);
    expect(text).not.toContain(`/event/${JOKGU_NEXT}`);
  });

  test("회원은 확정된 편성을 편짜기 보기로 본다", async ({ page }) => {
    await signIn(page, demoEmail(6));
    await pickClub(page, JOKGU_CLUB);
    await navigateInApp(page, `/event/${JOKGU_NEXT}`);
    await expect(page.getByRole("heading", { name: "목요 정기전" })).toBeVisible();
    await expect(page.getByLabel("참석자", { exact: true })).toBeVisible();
    await expect(page.getByLabel(/회원별 참석/, { exact: false })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: /회원별 참석/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "일정 수정" })).toHaveCount(0);
    await page.getByRole("button", { name: "편짜기 보기" }).click();
    await page.waitForURL(`**/event/${JOKGU_NEXT}/teams`);
  });

  test("월례회는 순위·핸디·일괄 입력·시상을 한 카드로 묶는다", async ({ page }) => {
    await signIn(page);
    await pickClub(page, GOLF_CLUB);
    await navigateInApp(page, `/event/${GOLF_LAST_MONTHLY}`);
    await expect(page.getByRole("heading", { name: /^\d+월 월례회$/ })).toBeVisible();
    await expect(page.getByText("응답 마감됨", { exact: false })).toBeVisible();
    // 지난 월례회: 이미 참석·마감 — 본문 카드와 하단 바(펼침 유지)를 각각 확인
    await expectRsvpCardAndBarXp(page, "참석");
    await expect(rsvpBarAnswerButton(page, "참석")).toBeDisabled();
    for (const entry of ["월례회 순위", "대회 핸디", "성적 일괄 입력", "시상 미리보기·확정"]) {
      await expect(page.getByRole("button", { name: entry })).toBeVisible();
    }
    await captureFull(page, "SCR-102-tournament-full.png");
  });
});

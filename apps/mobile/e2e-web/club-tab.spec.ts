import { expect, test, type Page } from "@playwright/test";

import { captureWithMockup } from "./compose";
import { anonKey, demoEmail, navigateInApp, pickClub, signIn } from "./demo";

// T-007b (P0): 클럽 탭 SCR-401(목업 ClubMenu) · 클럽 설정 SCR-424(목업 ClubSettings) ·
// 홈 시작 카드 SCR-101a(목업 HomeNewClub) · 세부 화면은 본문만 스크롤되고 헤더는 남는다 (DoD ④)

const GOLF_CLUB = "위시티 자이 굿샷";

test.beforeAll(() => {
  if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
});

/** 본문을 끝까지 굴린 뒤에도 고정 헤더(뒤로·제목)가 화면 안에 있어야 한다 */
async function expectHeaderStays(page: Page, title: string) {
  const back = page.getByRole("button", { name: "뒤로" });
  const heading = page.getByRole("heading", { name: title, exact: true }).first();
  await expect(back).toBeInViewport();
  await expect(heading).toBeInViewport();
  await page.mouse.move(195, 600);
  await page.mouse.wheel(0, 4000);
  await page.waitForTimeout(300);
  await expect(back).toBeInViewport();
  await expect(heading).toBeInViewport();
}

test("SCR-401 클럽 탭은 클럽 카드·모임 타일·운영·나 묶음 순서다", async ({ page }) => {
  await signIn(page);
  await pickClub(page, GOLF_CLUB);
  await page.getByRole("tab", { name: "클럽", exact: true }).click();
  await page.waitForURL("**/club");

  await expect(page.getByRole("heading", { name: GOLF_CLUB })).toBeVisible();
  await expect(page.getByText(/^골프 · 회원 \d+명 · 운영자$/)).toBeVisible();
  await expect(page.getByRole("button", { name: "회원 초대하기" })).toBeVisible();
  const tiles = page.getByRole("group", { name: "모임" });
  for (const tile of ["일정", "공지", "회원", "앨범", "시상 기록", "내 회비", "규칙", "회칙"])
    await expect(tiles.getByRole("button", { name: tile, exact: true })).toBeEnabled();
  await expect(page.getByRole("heading", { name: "운영 · 운영진만 보여요" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^회원 관리 · 가입 승인/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^이 클럽에서 쓰는 이름, / })).toBeVisible();
  // 예전 버튼 나열(알림 설정·일정 만들기 등)이 없다
  await expect(page.getByRole("button", { name: /^알림 설정/ })).toHaveCount(0);
  await page.waitForLoadState("networkidle");
  await captureWithMockup(page, { name: "SCR-401", title: "SCR-401 클럽 탭", mockup: "ClubMenu" });

  await tiles.getByRole("button", { name: "회칙", exact: true }).click();
  await page.waitForURL("**/bylaws");
  await expect(page.getByRole("heading", { name: "회칙", exact: true }).first()).toBeVisible();
});

test("SCR-401 회원에게는 운영 묶음이 보이지 않는다", async ({ page }) => {
  await signIn(page, demoEmail(5));
  await pickClub(page, GOLF_CLUB);
  await page.getByRole("tab", { name: "클럽", exact: true }).click();
  await expect(page.getByRole("heading", { name: "나", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "운영 · 운영진만 보여요" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "클럽 설정" })).toHaveCount(0);
});

test("SCR-424 클럽 설정은 묶음별 줄에 지금 값을 보여주고, 굴려도 헤더가 남는다", async ({
  page,
}) => {
  await signIn(page);
  await pickClub(page, GOLF_CLUB);
  await page.getByRole("tab", { name: "클럽", exact: true }).click();
  await page.getByRole("button", { name: "클럽 설정" }).click();
  await page.waitForURL("**/club/settings");

  for (const group of ["기본 정보", "운영", "가입·초대", "일정", "경기·시상"])
    await expect(page.getByRole("heading", { name: group, exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /^운영 방식, / })).toBeVisible();
  await expect(page.getByRole("button", { name: /^장소 관리, 기본 / })).toBeVisible();
  await expect(page.getByRole("button", { name: /^골프 티오프 기본값, \d+분 간격/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "로컬 규칙" })).toBeEnabled();
  await page.waitForLoadState("networkidle");
  await captureWithMockup(page, {
    name: "SCR-424",
    title: "SCR-424 클럽 설정",
    mockup: "ClubSettings",
  });

  await expectHeaderStays(page, "클럽 설정");
  // 본문은 실제로 굴러갔다: 맨 아래 안내가 보이고 첫 묶음 이름은 헤더 밑으로 사라졌다
  await expect(
    page.getByText("바꾼 설정은 바로 저장돼요. 지난 기록은 바뀌지 않아요."),
  ).toBeInViewport();
  await expect(page.getByRole("heading", { name: "기본 정보", exact: true })).not.toBeInViewport();
  await captureWithMockup(page, {
    name: "SCR-424-scrolled",
    title: "SCR-424 클럽 설정 — 끝까지 굴려도 헤더가 남아요",
    mockup: "ClubSettings",
  });

  await page.getByRole("button", { name: "뒤로" }).click();
  await page.waitForURL("**/club");
});

test("정산 방식 시트는 375×667에서 스크롤된다 (CLU-201)", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await signIn(page);
  await pickClub(page, GOLF_CLUB);
  await page.getByRole("tab", { name: "클럽", exact: true }).click();
  await page.getByRole("button", { name: "클럽 설정" }).click();
  await page.waitForURL("**/club/settings");

  await page.getByRole("button", { name: /^정산 방식·임박 취소/ }).click();
  const sheetTitle = page.getByRole("heading", { name: "정산 방식·임박 취소", exact: true });
  await expect(sheetTitle).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("heading", { name: "정산 방식", exact: true })).toBeInViewport();

  const saveLate = page.getByRole("button", { name: "임박 취소 규칙 저장" });
  await expect(saveLate).toBeVisible();
  // 작은 화면에서는 하단 저장이 잘려 있으므로 시트 본문을 굴려 보이게 한다
  await saveLate.scrollIntoViewIfNeeded();
  await expect(saveLate).toBeInViewport();
  await expect(page.getByRole("heading", { name: "임박 취소 규칙", exact: true })).toBeInViewport();
});

test("세부 화면들은 헤더가 고정되고 본문만 스크롤된다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 520 });
  await signIn(page);
  await pickClub(page, GOLF_CLUB);
  for (const [path, title] of [
    ["/notifications/settings", "알림 설정"],
    ["/club/membership", "회원 자격"],
    ["/rank/seasons", "시즌 기록"],
    ["/club/new", "클럽 만들기"],
  ] as const) {
    await navigateInApp(page, path);
    await expectHeaderStays(page, title);
  }
});

test("SCR-101a 새 클럽 시작 카드: 운영진에게 보이고 [닫기]는 다시 열어도 유지된다", async ({
  page,
}) => {
  const name = `시작 카드 ${Date.now() % 100000}`;
  await signIn(page, demoEmail(5));
  await page.goto("/club/new");
  await page.getByLabel("클럽 이름").fill(name);
  await page.getByRole("tab", { name: "골프" }).click();
  await page.getByRole("button", { name: "다음" }).click();
  await page.getByRole("button", { name: "다음" }).click();
  await page.getByRole("button", { name: "운영 설정 건너뛰기" }).click();
  await page.waitForURL("**/home**");

  await expect(page.getByRole("heading", { name: "클럽을 시작해 볼까요?" })).toBeVisible();
  await expect(page.getByText("4단계 중 1단계 끝 · 다 하면 사라져요")).toBeVisible();
  await expect(page.getByLabel("클럽 만들기, 끝났어요")).toBeVisible();
  // 02_IA §5: 고정 공지가 없는 새 클럽은 pinned_notice 블록을 숨긴다
  await expect(page.getByRole("heading", { name: "이번 시즌 Top 3" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "고정 공지" })).toHaveCount(0);
  await expect(page.getByText("고정된 공지가 없어요")).toHaveCount(0);
  for (const step of ["기본 장소 등록", "첫 일정 만들기", "회원 초대 · 명부 등록"])
    await expect(page.getByRole("button", { name: step })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await captureWithMockup(page, {
    name: "SCR-101a",
    title: "SCR-101a 새 클럽 시작 카드",
    mockup: "HomeNewClub",
  });

  await page.getByRole("button", { name: "닫기" }).click();
  await expect(page.getByText("클럽을 시작해 볼까요?")).toHaveCount(0);
  // [닫기]는 이 기기(IndexedDB)에 클럽·사용자별로 남는다: 저장이 끝난 뒤 새로 연다
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          new Promise<number>((resolve) => {
            const open = indexedDB.open("clubuptree");
            open.onsuccess = () => {
              const req = open.result.transaction("kv").objectStore("kv").getAllKeys();
              req.onsuccess = () =>
                resolve(
                  req.result.filter((k) => String(k).startsWith("home:setup-dismissed:")).length,
                );
            };
          }),
      ),
    )
    .toBe(1);
  await pickClub(page, name);
  await expect(page.getByText(/다음 일정|예정된 일정이 없어요/).first()).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(page.getByText("클럽을 시작해 볼까요?")).toHaveCount(0);
});

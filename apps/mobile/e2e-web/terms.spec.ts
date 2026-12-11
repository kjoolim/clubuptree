import { expect, test, type Page } from "@playwright/test";

import { captureWithMockup } from "./compose";
import { anonKey, navigateInApp, pickClub, signIn } from "./demo";

// T-120 완료 기준 (FR-A23·A25, SCR-433·433a): 클럽 설정 '임기·직책' → 지금 임기 운영진·기록,
// 지난 임기(역대 운영진), 직책 이름을 바꾸면 지금 임기 명단은 따라가고 지난 임기는 그대로,
// 직책 추가·보관, 운영진 지정.
// 데모: 굿샷 지금 임기 = 김운영(회장)·박총무(총무)·이경기(경기이사)·최민수(고문),
//       지난 임기 = 김운영(회장)·이경기(총무)·박총무(경기이사)·정현우(고문)

const GOLF_CLUB = "위시티 자이 굿샷";
const PAST = /^\d{4}년 운영진, 지난 임기$/;
const NOW = /^\d{4}년 운영진, 지금 임기$/;

async function openTitles(page: Page) {
  await navigateInApp(page, "/club/terms");
  await page.getByRole("button", { name: /^직책 관리, 직책 \d+개$/ }).click();
  await page.waitForURL("**/club/titles");
}

async function renameTitle(page: Page, from: string, to: string) {
  await page.getByRole("button", { name: new RegExp(`^${from}, `) }).click();
  await page.getByLabel("직책 이름").fill(to);
  await page.getByRole("button", { name: "저장", exact: true }).click();
  await expect(page.getByRole("button", { name: new RegExp(`^${to}, `) })).toBeVisible();
}

test.describe("운영진 임기·직책 (T-120)", () => {
  test.beforeAll(() => {
    if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
  });

  test("임기별 운영진과 기록을 보고, 직책을 바꿔도 지난 임기는 그대로다", async ({ page }) => {
    await signIn(page);
    await pickClub(page, GOLF_CLUB);

    // 클럽 설정 > 임기·직책 (목업 ClubSettings 줄)
    await navigateInApp(page, "/club/settings");
    await page.getByRole("button", { name: /^임기·직책, \d{4}년 운영진 · 직책 4개$/ }).click();
    await page.waitForURL("**/club/terms");

    await expect(page.getByRole("button", { name: NOW })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: "회장, 김운영(회장)" })).toBeVisible();
    await expect(page.getByRole("button", { name: "총무, 박총무" })).toBeVisible();
    await expect(page.getByRole("button", { name: "경기이사, 이경기" })).toBeVisible();
    await expect(page.getByRole("button", { name: "고문, 최민수" })).toBeVisible();
    await expect(page.getByRole("button", { name: /^회비 합계, 운영진만 보여요, / })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await captureWithMockup(page, {
      name: "SCR-433",
      title: "SCR-433 임기·직책 — 지금 임기 (목업 없음, 진입 줄은 ClubSettings)",
      mockup: "Terms",
    });

    // 지난 임기 = 역대 운영진
    await page.getByRole("button", { name: PAST }).click();
    await expect(page.getByRole("button", { name: "경기이사, 박총무" })).toBeVisible();
    await expect(page.getByRole("button", { name: "고문, 정현우" })).toBeVisible();
    await expect(page.getByRole("button", { name: "임기·운영진 고치기" })).toHaveCount(0);
    await captureWithMockup(page, {
      name: "SCR-433-history",
      title: "SCR-433 임기·직책 — 지난 임기(역대 운영진)",
      mockup: "Terms",
    });

    // 직책 관리: 경기이사 → 경기위원장
    await page.getByRole("button", { name: /^직책 관리, 직책 \d+개$/ }).click();
    await page.waitForURL("**/club/titles");
    await expect(page.getByRole("button", { name: "회장, 회장 · 삭제할 수 없어요" })).toBeVisible();
    await expect(page.getByRole("button", { name: "고문, 일반 회원 권한" })).toBeVisible();
    await expect(page.getByRole("button", { name: "회장 위로" })).toBeDisabled();
    await captureWithMockup(page, {
      name: "SCR-433a",
      title: "SCR-433a 직책 관리 (목업 없음)",
      mockup: "Titles",
    });
    await renameTitle(page, "경기이사", "경기위원장");

    await navigateInApp(page, "/club/terms");
    await expect(page.getByRole("button", { name: "경기위원장, 이경기" })).toBeVisible();
    await page.getByRole("button", { name: PAST }).click();
    await expect(page.getByRole("button", { name: "경기이사, 박총무" })).toBeVisible();

    // 다음 E2E를 위해 데모 이름으로 되돌린다
    await openTitles(page);
    await renameTitle(page, "경기위원장", "경기이사");
  });

  test("직책을 추가해 순서를 바꾸고 보관하며, 지금 임기에 운영진을 지정한다", async ({ page }) => {
    await signIn(page);
    await pickClub(page, GOLF_CLUB);
    await openTitles(page);

    await page.getByRole("button", { name: "직책 추가" }).click();
    await page.getByLabel("직책 이름").fill("홍보이사");
    await page.getByRole("radio", { name: "일반 회원 권한" }).click();
    await page.getByRole("button", { name: "저장", exact: true }).click();
    await expect(page.getByRole("button", { name: "홍보이사, 일반 회원 권한" })).toBeVisible();
    await page.getByRole("button", { name: "홍보이사 위로" }).click();
    await expect(page.getByRole("button", { name: "고문 아래로" })).toBeDisabled();

    // 지금 임기에 홍보이사로 정현우 지정 → 맡은 사람이 있어 보관 거부
    await navigateInApp(page, "/club/terms");
    await page.getByRole("button", { name: "임기·운영진 고치기" }).click();
    await page.waitForURL(/\/club\/term-edit\?id=/);
    await expect(page.getByRole("button", { name: "총무 박총무, 직책 바꾸기" })).toBeVisible();
    await page.getByRole("button", { name: "운영진 추가" }).click();
    await page.getByRole("radio", { name: "정현우" }).click();
    await page.getByRole("radio", { name: "홍보이사" }).click();
    await expect(page.getByRole("button", { name: "홍보이사 정현우, 직책 바꾸기" })).toBeVisible();
    await page.getByRole("button", { name: "저장", exact: true }).click();
    await page.waitForURL("**/club/terms");
    await expect(page.getByRole("button", { name: "홍보이사, 정현우" })).toBeVisible();

    await openTitles(page);
    await page.getByRole("button", { name: /^홍보이사, / }).click();
    await page.getByRole("button", { name: "직책 삭제" }).click();
    await expect(
      page.getByText("지금 임기에 이 직책을 맡은 사람이 있어요.", { exact: false }),
    ).toBeVisible();
    await page.getByLabel("직책 고치기").getByRole("button", { name: "닫기" }).click();

    // 정현우를 빼고 나면 보관된다
    await navigateInApp(page, "/club/terms");
    await page.getByRole("button", { name: "임기·운영진 고치기" }).click();
    await page.getByRole("button", { name: "홍보이사 정현우 빼기" }).click();
    await page.getByRole("button", { name: "저장", exact: true }).click();
    await page.waitForURL("**/club/terms");
    await expect(page.getByRole("button", { name: "홍보이사, 정현우" })).toHaveCount(0);

    await openTitles(page);
    await page.getByRole("button", { name: /^홍보이사, / }).click();
    await page.getByRole("button", { name: "직책 삭제" }).click();
    await expect(page.getByRole("button", { name: /^홍보이사, / })).toHaveCount(0);
    await expect(page.getByText(/^보관한 직책 \d+개$/)).toBeVisible();
  });
});

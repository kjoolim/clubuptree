import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

import { expect, test } from "@playwright/test";

import { anonKey, pickClub, signIn } from "./demo";

// T-007a: 공통 상단 바·하단 탭 바를 목업대로 (IMPLEMENTATION_GUIDE 1장 "하단 탭 바·상단 바", #73 리뷰)
// 데모: 족구 클럽에서 회원(6)이 넣은 경기를 데모 사용자(1)가 확인해야 한다 → 기록 탭 배지 1

test.beforeAll(() => {
  if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
});

test("탭 바는 선 아이콘, 기록 탭에 확인 요청 배지가 있고 확인하면 사라진다", async ({ page }) => {
  await signIn(page);
  await pickClub(page, "위시티 족구");

  for (const name of ["홈", "랭킹", "클럽"]) {
    const tab = page.getByRole("tab", { name, exact: true });
    await expect(tab).toBeVisible();
    await expect(tab.locator("svg").first()).toBeVisible();
  }
  const record = page.getByRole("tab", { name: "기록, 확인 요청 1건" });
  await expect(record).toBeVisible();
  await expect(record.getByText("1", { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/^[⌂✎♛☺◎▾]$/)).toHaveCount(0);

  await expect(page.getByRole("button", { name: "클럽 전환" }).locator("svg")).toHaveCount(1);
  await expect(page.getByRole("button", { name: /^알림/ }).locator("svg")).toHaveCount(1);

  await record.click();
  await page.waitForURL("**/record");
  // SCR-201 목업 Record 순서: 확인 요청 n건 카드([결과 맞아요]·[이의제기]) → 최근 경기 → 경기 기록하기
  await expect(page.getByRole("heading", { name: "확인 요청 1건" })).toBeVisible();
  await expect(page.getByText("● 1팀", { exact: true })).toBeVisible();
  await expect(page.getByText(/^세트 /)).toBeVisible();
  await expect(page.getByRole("button", { name: "이의제기" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "최근 경기" })).toBeVisible();
  await expect(page.getByRole("button", { name: /상대 확인을 기다리는 중/ }).first()).toBeVisible();
  const cta = page.getByRole("button", { name: "경기 기록하기" });
  await expect(cta).toBeVisible();
  // 최근 경기는 내가 뛴 경기만 (#86 리뷰): 남의 경기 줄 "● 1팀 … ▲ 2팀"이 없다
  const rows = page.getByRole("button", { name: /^(승|패) .*, (상대 확인을|확정|이의제기)/ });
  await expect(rows.first()).toBeVisible();
  await expect(page.getByRole("button", { name: /^● 1팀 .* ▲ 2팀,/ })).toHaveCount(0);
  // 떠 있는 버튼이 마지막 줄을 가리지 않는다: 끝까지 스크롤하면 마지막 줄 전체가 버튼 위에 보인다
  const last = rows.last();
  await last.scrollIntoViewIfNeeded();
  await page.getByRole("heading", { name: "최근 경기" }).hover();
  await page.mouse.wheel(0, 2000);
  await expect
    .poll(async () => {
      const r = (await last.boundingBox())!;
      return r.y + r.height;
    })
    .toBeLessThanOrEqual((await cta.boundingBox())!.y);
  const compareDir = join(resolve(__dirname, "../../.."), "artifacts/screens/compare");
  mkdirSync(compareDir, { recursive: true });
  await page.screenshot({ path: join(compareDir, "SCR-201-bottom.png") });
  await expect(last).toBeInViewport({ ratio: 1 });
  const rowBox = (await last.boundingBox())!;
  const ctaBox = (await cta.boundingBox())!;
  expect(rowBox.y + rowBox.height).toBeLessThanOrEqual(ctaBox.y);
  await page.getByRole("button", { name: "결과 맞아요" }).first().click();
  await expect(page.getByRole("tab", { name: "기록", exact: true })).toBeVisible();
  await expect(page.getByRole("tab", { name: /확인 요청/ })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: /확인 요청/ })).toHaveCount(0);
});

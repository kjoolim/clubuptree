import { expect, test } from "@playwright/test";

import { captureWithMockup } from "./compose";
import { anonKey, demoEmail, navigateInApp, pickClub, signIn } from "./demo";

// T-130: 배드민턴 종목·설정·급수 — CI screens 잡에서 비교 캡처 갱신
// SCR-101a(족구·배드민턴 힌트) · 클럽 만들기 종목 · SCR-614 급수 · SCR-424 배드민턴 설정

test.beforeAll(() => {
  if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
});

test("클럽 만들기 종목에 배드민턴이 있다", async ({ page }) => {
  await signIn(page, demoEmail(5));
  await page.goto("/club/new");
  await expect(page.getByRole("tab", { name: "족구" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "골프" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "배드민턴" })).toBeVisible();
  await page.getByRole("tab", { name: "배드민턴" }).click();
  await page.waitForLoadState("networkidle");
  await captureWithMockup(page, {
    name: "SCR-create-badminton",
    title: "클럽 만들기 · 배드민턴 종목 (T-130)",
    mockup: "HomeNewClub",
  });
});

test("SCR-101a 배드민턴 클럽은 월례회 1년치 문구가 없다", async ({ page }) => {
  const name = `배드민턴 시작 ${Date.now() % 100000}`;
  await signIn(page, demoEmail(5));
  await page.goto("/club/new");
  await page.getByLabel("클럽 이름").fill(name);
  await page.getByRole("tab", { name: "배드민턴" }).click();
  await page.getByRole("button", { name: "다음" }).click();
  await page.getByRole("button", { name: "다음" }).click();
  await page.getByRole("button", { name: "운영 설정 건너뛰기" }).click();
  await page.waitForURL("**/home**");

  await expect(page.getByRole("heading", { name: "클럽을 시작해 볼까요?" })).toBeVisible();
  await expect(page.getByText("정기 모임을 잡아 보세요")).toBeVisible();
  await expect(page.getByText("월례회는 1년치를 한 번에")).toHaveCount(0);
  await page.waitForLoadState("networkidle");
  await captureWithMockup(page, {
    name: "SCR-101a-badminton",
    title: "SCR-101a 시작 카드 · 배드민턴 (월례회 문구 없음)",
    mockup: "HomeNewClub",
  });
});

test("SCR-614 급수 관리·SCR-424 배드민턴 설정", async ({ page }) => {
  const name = `급수클럽 ${Date.now() % 100000}`;
  await signIn(page, demoEmail(5));
  await page.goto("/club/new");
  await page.getByLabel("클럽 이름").fill(name);
  await page.getByRole("tab", { name: "배드민턴" }).click();
  await page.getByRole("button", { name: "다음" }).click();
  await page.getByRole("button", { name: "다음" }).click();
  await page.getByRole("button", { name: "운영 설정 건너뛰기" }).click();
  await page.waitForURL("**/home**");

  await navigateInApp(page, "/club/settings");
  await expect(page.getByRole("button", { name: /^경기 방식/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^급수 관리/ })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await captureWithMockup(page, {
    name: "SCR-424-badminton",
    title: "SCR-424 클럽 설정 · 배드민턴",
    mockup: "ClubSettings",
  });

  await page.getByRole("button", { name: /^급수 관리/ }).click();
  await page.waitForURL("**/club/grades");
  await expect(page.getByRole("heading", { name: "급수 관리" })).toBeVisible();
  await expect(page.getByText("급수 단계")).toBeVisible();
  await expect(page.getByText("회원별 급수")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await captureWithMockup(page, {
    name: "SCR-614",
    title: "SCR-614 급수 관리 (T-130)",
    mockup: "ClubSettings",
  });
  await pickClub(page, name);
});

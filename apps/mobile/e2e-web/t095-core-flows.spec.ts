import { join } from "node:path";

import { expect, test, type Browser, type Page } from "@playwright/test";

import {
  anonKey,
  demoEmail,
  navigateInApp,
  pickClub,
  signIn,
  supabaseUrl,
} from "./demo";

/**
 * T-095 · 08_TEST_PLAN §7 TC-E2E-01~05·09
 * FLOW-01 가입 · FLOW-02 참석 · FLOW-04 족구 · FLOW-05 골프 · FLOW-10 업로드 · FLOW-16 안내
 *
 * 공유 사이트 `/i/{code}`(OG)는 웹앱이 아니라 WEB. 웹앱 E2E는 `/invite/{code}`로 같은 가입 흐름을 검증한다.
 * CI screens는 mailpit 없이 뜨므로 이메일 OTP 검증 대신 로그인 화면까지 UI를 탄 뒤 데모 세션을 주입한다.
 */

const DEMO_PASSWORD = "demo-pass-1234";
const FIXTURES = join(__dirname, "fixtures");
const JOKGU_NEXT = "e0000000-0000-4000-8000-000000000011";
/** seed demo_uid(n) = d0000000-0000-4000-8000-{n padded 12} */
const demoUid = (n: number) =>
  `d0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

type AuthSession = { access_token: string; refresh_token?: string; userId: string };

/** password grant 전체 JSON (supabase-js localStorage 세션과 동일 형태) */
async function authTokenResponse(email: string): Promise<Record<string, unknown>> {
  const res = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: anonKey, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: DEMO_PASSWORD }),
  });
  if (!res.ok) throw new Error(`login ${email}: ${res.status} ${await res.text()}`);
  return (await res.json()) as Record<string, unknown>;
}

async function login(email: string): Promise<AuthSession> {
  const json = await authTokenResponse(email);
  const access_token = String(json.access_token ?? "");
  const refresh_token =
    typeof json.refresh_token === "string" ? json.refresh_token : undefined;
  const userObj = json.user as { id?: string } | undefined;
  let userId = userObj?.id;
  if (!userId) {
    const part = access_token.split(".")[1];
    if (!part) throw new Error(`no uid for ${email}`);
    userId = (JSON.parse(Buffer.from(part, "base64url").toString("utf8")) as { sub: string }).sub;
  }
  return { access_token, refresh_token, userId };
}

async function rpcAs(
  session: AuthSession,
  fn: string,
  body: Record<string, unknown>,
): Promise<unknown> {
  const res = await fetch(`${supabaseUrl}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${session.access_token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`rpc ${fn}: ${res.status} ${await res.text()}`);
  const text = await res.text();
  if (!text) return null;
  return JSON.parse(text) as unknown;
}

async function clubIdByName(session: AuthSession, name: string): Promise<string> {
  const res = await fetch(
    `${supabaseUrl}/rest/v1/clubs?name=eq.${encodeURIComponent(name)}&select=id&limit=1`,
    {
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${session.access_token}`,
      },
    },
  );
  if (!res.ok) throw new Error(`clubs lookup: ${res.status} ${await res.text()}`);
  const rows = (await res.json()) as { id: string }[];
  const id = rows[0]?.id;
  if (!id) throw new Error(`club not found: ${name}`);
  return id;
}

function storageKey() {
  return `sb-${new URL(supabaseUrl).hostname.split(".")[0]}-auth-token`;
}

/** 로그인 화면에 도착한 뒤 OTP 성공을 데모 세션으로 대체 (CI mailpit 없음) */
async function injectDemoSession(page: Page, email: string) {
  // supabase-js가 읽는 전체 토큰 응답을 넣는다(access_token만 있으면 세션 복원 실패)
  const session = await authTokenResponse(email);
  await page.evaluate(
    ([key, value]) => {
      localStorage.setItem(key, value);
      localStorage.setItem("clubuptree:onboardingDone", "1");
    },
    [storageKey(), JSON.stringify(session)] as const,
  );
  await page.reload();
}

async function goingCount(page: Page) {
  const label = await page
    .getByRole("progressbar", { name: /^참석 \d+명, 정원 \d+명$/ })
    .getAttribute("aria-label");
  return Number(label?.match(/참석 (\d+)명/)?.[1]);
}

test.beforeAll(() => {
  if (!anonKey) throw new Error("SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)");
});

test.describe("T-095 E2E 핵심 흐름", () => {
  test("TC-E2E-01 FLOW-01 초대 링크 → 로그인 → 클럽 홈 (60초·탭 8회 이하)", async ({
    page,
  }) => {
    const stamp = Date.now() % 100000;
    const clubName = `E2E가입 ${stamp}`;
    const owner = await login(demoEmail(1));
    const joinerEmail = demoEmail(8);

    const clubId = (await rpcAs(owner, "create_club", {
      p_name: clubName,
      p_sport: "jokgu",
      p_region: null,
      p_country: "KR",
      p_template: "event_first",
      p_setup: null,
    })) as string;
    const invite = (await rpcAs(owner, "create_invite", {
      p_club_id: clubId,
      p_expires_at: null,
      p_max_uses: 4,
    })) as { code: string };

    let taps = 0;
    const started = Date.now();

    await page.goto(`/invite/${invite.code}`);
    await expect(page.getByRole("heading", { name: "클럽 초대" })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText(clubName, { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "로그인하고 가입" }).click();
    taps += 1;
    await page.waitForURL("**/login**");
    await expect(page.getByRole("heading", { name: "ClubUpTree" })).toBeVisible();

    await page.getByLabel("email@example.com").fill(joinerEmail);
    taps += 1;
    const otpReq = page.waitForResponse(
      (res) => res.url().includes("/auth/v1/otp") || res.url().includes("/auth/v1/"),
      { timeout: 15_000 },
    );
    await page.getByRole("button", { name: "인증번호 받기" }).click();
    taps += 1;
    await otpReq.catch(() => undefined);
    // CI는 mailpit 없음 → OTP UI까지 탄 뒤 세션 주입. returnTo Strict Mode 소모 회피 위해 초대 복귀.
    await injectDemoSession(page, joinerEmail);
    await page.goto(`/invite/${invite.code}`);
    await expect(page.getByRole("heading", { name: "클럽 초대" })).toBeVisible({
      timeout: 15_000,
    });
    // 세션 hydrate 후 라벨이 "가입하기"로 바뀐다(비로그인이면 "로그인하고 가입")
    const joinCta = page.getByRole("button", { name: "가입하기" });
    await expect(joinCta).toBeVisible({ timeout: 15_000 });
    await joinCta.click();
    taps += 1;
    await expect(page.getByRole("heading", { name: "클럽 가입" })).toBeVisible({
      timeout: 15_000,
    });
    // 기본 require_bylaw_consent=false → "가입 신청". T-065로 켜진 클럽은 회칙 동의 단계.
    const bylawsNext = page.getByRole("button", { name: "다음, 회칙 보기" });
    if (await bylawsNext.isVisible().catch(() => false)) {
      await bylawsNext.click();
      taps += 1;
      const agree = page.getByRole("button", { name: "동의하고 가입" });
      await expect(agree).toBeVisible({ timeout: 15_000 });
      await agree.click();
      taps += 1;
    } else {
      const submit = page.getByRole("button", { name: "가입 신청" });
      await expect(submit).toBeVisible();
      await submit.click();
      taps += 1;
    }

    await page.waitForURL("**/home**", { timeout: 20_000 });
    await expect(page.getByRole("button", { name: "클럽 전환" })).toContainText(clubName);
    expect(Date.now() - started).toBeLessThan(60_000);
    expect(taps).toBeLessThanOrEqual(8);
  });

  test("TC-E2E-02 FLOW-02 일정 참석 → 다른 화면 참석 수 실시간 +1", async ({
    page,
    browser,
  }) => {
    const stamp = Date.now() % 100000;
    const clubName = `E2E참석 ${stamp}`;
    const owner = await login(demoEmail(1));
    const member = await login(demoEmail(5));

    const clubId = (await rpcAs(owner, "create_club", {
      p_name: clubName,
      p_sport: "jokgu",
      p_region: null,
      p_country: "KR",
      p_template: "event_first",
      p_setup: null,
    })) as string;
    const invite = (await rpcAs(owner, "create_invite", {
      p_club_id: clubId,
      p_expires_at: null,
      p_max_uses: 4,
    })) as { code: string };
    await rpcAs(member, "accept_invite", {
      p_code: invite.code,
      p_display_name: null,
      p_bylaw_version_id: null,
    });

    const eventId = (await rpcAs(owner, "upsert_event", {
      p_event: {
        club_id: clubId,
        title: `참석 정기 ${stamp}`,
        kind: "regular",
        starts_at: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString(),
        capacity: 12,
      },
    })) as string;

    await signIn(page);
    await pickClub(page, clubName);
    await navigateInApp(page, `/event/${eventId}`);
    await expect(page.getByRole("heading", { name: `참석 정기 ${stamp}` })).toBeVisible({
      timeout: 15_000,
    });
    const before = await goingCount(page);

    const other = await browser.newContext();
    const otherPage = await other.newPage();
    await signIn(otherPage, demoEmail(5));
    await pickClub(otherPage, clubName);
    await navigateInApp(otherPage, `/event/${eventId}`);
    await expect(otherPage.getByRole("heading", { name: `참석 정기 ${stamp}` })).toBeVisible({
      timeout: 15_000,
    });
    const rsvpRpc = otherPage.waitForResponse(
      (res) => res.url().includes("/rest/v1/rpc/rsvp") && res.ok(),
      { timeout: 15_000 },
    );
    await otherPage.getByRole("button", { name: "참석", exact: true }).click();
    await rsvpRpc;
    // 본문 카드·하단 바 각각 (문구 중복으로 getByText 대신 label, 의미 동일)
    await expect(otherPage.getByLabel("참석 여부", { exact: true })).toContainText("참석으로 응답했어요");
    await expect(otherPage.getByLabel("참석으로 응답했어요 · +5 XP")).toBeVisible();
    await other.close();

    await expect(
      page.getByRole("progressbar", { name: new RegExp(`^참석 ${before + 1}명, 정원 \\d+명$`) }),
    ).toBeVisible({ timeout: 15_000 });
  });

  test("TC-E2E-03 FLOW-04 출석 확정 → 편짜기 → 경기 확인 → 랭킹", async ({ page }) => {
    // app-bars가 시드 확인 요청을 먼저 비우므로, 비운영진(demo6)이 새 pending을 만든다.
    const entrant = await login(demoEmail(6));
    const jokguId = await clubIdByName(entrant, "위시티 족구");
    await rpcAs(entrant, "submit_jokgu_match", {
      p_payload: {
        club_id: jokguId,
        played_at: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
        side1: [demoUid(6), demoUid(9), demoUid(10), demoUid(12)],
        side2: [demoUid(1), demoUid(7), demoUid(8), demoUid(11)],
        sets: [
          { s1: 15, s2: 13 },
          { s1: 11, s2: 15 },
          { s1: 15, s2: 12 },
        ],
      },
    });

    await signIn(page);
    await pickClub(page, "위시티 족구");

    // 1) 출석 확정 (명단)
    await navigateInApp(page, `/event/${JOKGU_NEXT}/attendance`);
    await expect(page.getByRole("heading", { name: "출석 체크" })).toBeVisible({
      timeout: 15_000,
    });
    const confirm = page.getByRole("button", { name: "출석 확정" });
    if (await confirm.isEnabled()) {
      await confirm.click();
      await expect(page.getByText(/출석 \d+명/)).toBeVisible({ timeout: 15_000 });
    } else {
      await expect(page.getByText(/출석 \d+명/)).toBeVisible();
    }

    // 2) 편짜기(이미 시드 확정) — 확정 상태·팀 헤더
    await navigateInApp(page, `/event/${JOKGU_NEXT}/teams`);
    await expect(page.getByRole("heading", { name: "● 1팀" })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("편성을 확정했어요").filter({ visible: true })).toBeVisible();

    // 3) 기록 탭 확인 요청 → 상대 확인
    await navigateInApp(page, "/record");
    await expect(page.getByRole("heading", { name: /^확인 요청/ })).toBeVisible({
      timeout: 15_000,
    });
    const confirmBtn = page.getByRole("button", { name: "결과 맞아요" }).first();
    await expect(confirmBtn).toBeVisible();
    const confirmRpc = page.waitForResponse(
      (res) => res.url().includes("/rest/v1/rpc/confirm_match") && res.ok(),
      { timeout: 20_000 },
    );
    await confirmBtn.click();
    await confirmRpc;
    await expect
      .poll(
        async () =>
          page
            .getByRole("heading", { name: /^확인 요청/ })
            .isVisible()
            .catch(() => false),
        { timeout: 15_000 },
      )
      .toBe(false);

    // 4) 랭킹 탭
    await navigateInApp(page, "/rank");
    await expect(page.getByRole("button", { name: /^내 순위/ })).toBeVisible({ timeout: 15_000 });
  });

  test("TC-E2E-04 FLOW-05 골프 라운드 입력 → 동반자 확인 → 핸디캡", async ({
    page,
    browser,
  }) => {
    const stamp = Date.now() % 100000;
    const course = `E2E핸디코스 ${stamp}`;

    // 운영진(demo1)은 submit_golf_round가 즉시 확정이라 동반자 확인이 안 뜬다 → 일반 회원(demo5)
    await signIn(page, demoEmail(5));
    await pickClub(page, "위시티 자이 굿샷");
    await navigateInApp(page, "/match/new/golf");
    await expect(page.getByRole("tab", { name: "스크린", selected: true })).toBeVisible({
      timeout: 15_000,
    });

    await page.getByLabel("코스", { exact: true }).fill(course);
    await page.getByRole("button", { name: "동반자 추가" }).click();
    await page.getByRole("button", { name: "박총무" }).click();
    await page.getByRole("button", { name: "닫기" }).last().click();

    for (const d of "90") {
      await page.getByRole("button", { name: d, exact: true }).click();
    }
    await page.getByRole("button", { name: "박총무 타수 입력" }).click();
    for (const d of "95") {
      await page.getByRole("button", { name: d, exact: true }).click();
    }

    await page.getByRole("button", { name: "저장하고 동반자에게 확인 요청" }).click();
    await expect(page.getByText("동반자에게 확인 요청을 보냈어요")).toBeVisible({
      timeout: 15_000,
    });

    const companion = await browser.newContext();
    const companionPage = await companion.newPage();
    await signIn(companionPage, demoEmail(2));
    await pickClub(companionPage, "위시티 자이 굿샷");
    await navigateInApp(companionPage, "/record");
    await expect(companionPage.getByRole("heading", { name: /^확인 요청/ })).toBeVisible({
      timeout: 15_000,
    });
    // busy 중 isVisible이면 재클릭이 막히므로, 활성화된 버튼만 확인하고 UI가 비울 때까지 반복
    for (;;) {
      const pendingHeading = companionPage.getByRole("heading", { name: /^확인 요청/ });
      if ((await pendingHeading.count()) === 0) break;
      const confirmBtn = companionPage.getByRole("button", { name: "결과 맞아요" }).first();
      await expect(confirmBtn).toBeEnabled({ timeout: 15_000 });
      const confirmRpc = companionPage.waitForResponse(
        (res) => res.url().includes("/rest/v1/rpc/confirm_match") && res.ok(),
        { timeout: 20_000 },
      );
      await confirmBtn.click();
      await confirmRpc;
      // 이 카드가 사라지거나(다음 카드가 있으면) 다음 버튼이 다시 활성화될 때까지
      await expect
        .poll(
          async () => {
            if ((await pendingHeading.count()) === 0) return "cleared";
            const next = companionPage.getByRole("button", { name: "결과 맞아요" }).first();
            if (!(await next.isVisible().catch(() => false))) return "cleared";
            return (await next.isEnabled().catch(() => false)) ? "ready" : "busy";
          },
          { timeout: 15_000 },
        )
        .not.toBe("busy");
    }
    await expect(companionPage.getByRole("heading", { name: /^확인 요청/ })).toHaveCount(0);
    await companion.close();

    // 시드에 이미 3라운드 이상 → 핸디 숫자 표시. 새 확정 라운드 반영 후 랭킹
    await navigateInApp(page, "/rank");
    await expect(page.getByRole("tab", { name: "스크린" })).toBeVisible({ timeout: 15_000 });
    await page.getByRole("tab", { name: "스크린" }).click();
    const myRank = page.getByRole("button", { name: /^내 순위/ });
    await expect(myRank).toBeVisible({ timeout: 15_000 });
    // 배치 중이 아닌 숫자 핸디(시드 3라운드+)
    await expect(myRank).not.toContainText("배치 중");
  });

  test("TC-E2E-05 FLOW-10 사진 10장 업로드·오프라인 재시도", async ({ page, context }) => {
    await signIn(page);
    await pickClub(page, "위시티 자이 굿샷");
    await navigateInApp(page, "/albums");
    await expect(page.getByRole("heading", { name: "앨범" })).toBeVisible({ timeout: 15_000 });

    await page.getByRole("button", { name: "앨범 만들기" }).first().click();
    await page.getByLabel("앨범 이름").fill(`E2E업로드 ${Date.now() % 100000}`);
    await page.getByRole("button", { name: "앨범 만들기" }).last().click();
    await expect(page.getByRole("button", { name: "첫 사진 올리기" })).toBeVisible({
      timeout: 15_000,
    });

    const files = Array.from({ length: 10 }, (_, i) =>
      join(FIXTURES, `photo-${String(i).padStart(2, "0")}.png`),
    );

    const [chooser] = await Promise.all([
      page.waitForEvent("filechooser"),
      page.getByRole("button", { name: "첫 사진 올리기" }).click(),
    ]);
    // 중간에 끊김을 재현: 절반만 고른 뒤 나머지를 오프라인에서 올려 실패 → 재시도
    await chooser.setFiles(files.slice(0, 5));
    await expect
      .poll(async () => page.getByText(/사진 5/).isVisible().catch(() => false), {
        timeout: 90_000,
      })
      .toBe(true);

    await context.setOffline(true);
    const [chooser2] = await Promise.all([
      page.waitForEvent("filechooser"),
      page.getByRole("button", { name: "사진·영상 올리기" }).click(),
    ]);
    await chooser2.setFiles(files.slice(5));
    await expect(page.getByRole("button", { name: "다시 시도" })).toBeVisible({
      timeout: 30_000,
    });

    await context.setOffline(false);
    await page.getByRole("button", { name: "다시 시도" }).click();
    await expect
      .poll(
        async () => page.getByText(/사진 10/).isVisible().catch(() => false),
        { timeout: 90_000 },
      )
      .toBe(true);
  });

  test("TC-E2E-09 FLOW-16 카톡 인앱·iPhone·Android 안내", async ({ browser }) => {
    await assertKakaoBanner(browser);
    await assertIosInstallGuide(browser);
    await assertAndroidPushToggle(browser);
  });
});

async function withUa(browser: Browser, userAgent: string, run: (page: Page) => Promise<void>) {
  const ctx = await browser.newContext({
    userAgent,
    viewport: { width: 390, height: 844 },
    locale: "ko-KR",
    timezoneId: "Asia/Seoul",
    colorScheme: "light",
  });
  const page = await ctx.newPage();
  try {
    await run(page);
  } finally {
    await ctx.close();
  }
}

async function assertKakaoBanner(browser: Browser) {
  await withUa(
    browser,
    "Mozilla/5.0 (Linux; Android 14; SM-S911N) AppleWebKit/537.36 KAKAOTALK",
    async (page) => {
      await signIn(page);
      await pickClub(page, "위시티 자이 굿샷");
      // AppUpdateBanner(alert)와 동시에 뜰 수 있어 카톡 문구로 범위를 좁힌다
      const kakaoAlert = page.getByRole("alert").filter({
        hasText: "카카오톡 안에서 열렸어요",
      });
      await expect(kakaoAlert).toBeVisible({ timeout: 15_000 });
      await expect(page.getByRole("button", { name: "외부 브라우저로 열기" })).toBeVisible();
      await page.getByRole("button", { name: "카카오톡 안내 닫기" }).click();
      await expect(page.getByRole("button", { name: "외부 브라우저로 열기" })).toHaveCount(0);
    },
  );
}

async function assertIosInstallGuide(browser: Browser) {
  await withUa(
    browser,
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
    async (page) => {
      await signIn(page);
      await pickClub(page, "위시티 자이 굿샷");
      await navigateInApp(page, "/notifications/settings");
      await expect(page.getByRole("heading", { name: "알림 설정" })).toBeVisible({
        timeout: 15_000,
      });
      // IosInstallGuide 제목 Text는 accessibilityRole="header" → heading (Playwright에 summary role 없음)
      await expect(
        page.getByRole("heading", { name: "홈 화면에 추가하면 알림을 받을 수 있어요" }),
      ).toBeVisible();
      await expect(page.getByText("Safari 아래쪽 [공유] 버튼을 눌러요")).toBeVisible();
      // T-097: 첫 참석 직후 시트·[다음에] 30일 숨김·Android 설치 버튼은 아직 InstallPrompt 어댑터 몫
    },
  );
}

async function assertAndroidPushToggle(browser: Browser) {
  await withUa(
    browser,
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36",
    async (page) => {
      await signIn(page);
      await pickClub(page, "위시티 자이 굿샷");
      await navigateInApp(page, "/notifications/settings");
      await expect(page.getByRole("heading", { name: "알림 설정" })).toBeVisible({
        timeout: 15_000,
      });
      await expect(page.getByRole("switch", { name: "웹 푸시 받기" })).toBeVisible();
      await expect(
        page.getByRole("heading", { name: "홈 화면에 추가하면 알림을 받을 수 있어요" }),
      ).toHaveCount(0);
    },
  );
}

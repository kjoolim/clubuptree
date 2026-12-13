import { expect, test } from '@playwright/test';

import { captureWithMockup } from './compose';
import { anonKey, demoEmail, navigateInApp, pickClub, signIn, supabaseUrl } from './demo';

// T-134: SCR-611 코트 게임 — 세션을 연 뒤 진행 중 게임 응답을 가로채 캡처 (목업 BadmintonCourt)

function ymd(d: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

async function demoUserId(email: string) {
  const res = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: anonKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'demo-pass-1234' }),
  });
  if (!res.ok) throw new Error(`demo user id: ${res.status}`);
  const json = (await res.json()) as { user?: { id?: string }; access_token?: string };
  if (json.user?.id) return json.user.id;
  const part = String(json.access_token ?? '').split('.')[1];
  if (!part) throw new Error('demo user id: no token');
  const payload = JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as { sub: string };
  return payload.sub;
}

test.beforeAll(() => {
  if (!anonKey) throw new Error('SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)');
});

test('SCR-611 코트 게임 화면', async ({ page }) => {
  const stamp = Date.now() % 100000;
  const clubName = `코트클럽 ${stamp}`;
  const eventTitle = `코트 정기 ${stamp}`;
  const email = demoEmail(5);
  const me = await demoUserId(email);
  const gameId = '11111111-1111-4111-8111-111111111111';
  const u2 = '22222222-2222-4222-8222-222222222222';
  const u3 = '33333333-3333-4333-8333-333333333333';
  const u4 = '44444444-4444-4444-8444-444444444444';

  await signIn(page, email);
  await page.goto('/club/new');
  await page.getByLabel('클럽 이름').fill(clubName);
  await page.getByRole('tab', { name: '배드민턴' }).click();
  await page.getByRole('button', { name: '다음' }).click();
  await page.getByRole('button', { name: '다음' }).click();
  await page.getByRole('button', { name: '운영 설정 건너뛰기' }).click();
  await page.waitForURL('**/home**');
  await pickClub(page, clubName);

  await navigateInApp(page, '/event/new');
  await page.getByLabel('제목').fill(eventTitle);
  const start = new Date();
  start.setDate(start.getDate() + 2);
  await page.getByLabel('시작 날짜').fill(ymd(start));
  await page.getByLabel('시작 시간').fill('19:00');
  await page.getByRole('button', { name: '저장', exact: true }).click();
  await expect(page.getByText('일정을 만들었어요')).toBeVisible({ timeout: 20000 });
  await page.getByRole('button', { name: '일정 보기' }).click();
  await page.waitForURL(/\/event\/[0-9a-f-]+$/, { timeout: 20000 });

  const openBtn = page.getByRole('button', { name: '게임판 열기' });
  await openBtn.waitFor({ state: 'visible', timeout: 20000 });
  await openBtn.click();
  await page.waitForURL('**/session/new**');
  await expect(page.getByRole('heading', { name: '게임판 열기' })).toBeVisible({ timeout: 15000 });
  await page.getByRole('button', { name: '게임판 열기' }).click();
  await page.waitForURL(/\/session\/[0-9a-f-]+$/);
  const sessionId = page.url().match(/\/session\/([0-9a-f-]+)/)?.[1];
  expect(sessionId).toBeTruthy();

  const format = {
    id: 'std',
    label: '25점 1게임',
    points: 25,
    games_to_win: 1,
    deuce_cap: 30,
  };

  // loadGame이 쓰는 REST를 가로채 목업과 같은 진행 중 코트 상태를 보여 준다
  await page.route('**/rest/v1/session_games**', async (route) => {
    const url = route.request().url();
    if (route.request().method() === 'GET' && url.includes(gameId)) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: gameId,
          session_id: sessionId,
          seq: 1,
          status: 'playing',
          court_no: 2,
          team1: [u2, u3],
          team2: [me, u4],
          format,
          scores: [{ t1: 16, t2: 19 }],
          winner: null,
          source: 'auto',
          called_at: new Date(Date.now() - 10 * 60_000).toISOString(),
          started_at: new Date(Date.now() - 7 * 60_000 - 42_000).toISOString(),
          finished_at: null,
          pending_format: null,
          pending_format_by: null,
          updated_by: u4,
          updated_at: new Date(Date.now() - 2000).toISOString(),
        }),
      });
      return;
    }
    await route.continue();
  });

  await page.route('**/rest/v1/session_game_edits**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        {
          id: 1,
          game_id: gameId,
          edited_by: u4,
          before: { scores: [{ t1: 16, t2: 18 }] },
          after: { scores: [{ t1: 16, t2: 19 }] },
          reason: null,
          created_at: new Date(Date.now() - 2000).toISOString(),
        },
      ]),
    });
  });

  await page.route('**/rest/v1/rpc/list_club_members**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { user_id: me, name: '나' },
        { user_id: u2, name: '정민수' },
        { user_id: u3, name: '윤서아' },
        { user_id: u4, name: '조현우' },
      ]),
    });
  });

  await page.route('**/rest/v1/member_grades**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { user_id: me, grade: 'C' },
        { user_id: u2, grade: 'B' },
        { user_id: u3, grade: 'C' },
        { user_id: u4, grade: 'B' },
      ]),
    });
  });

  await page.route('**/rest/v1/club_settings**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ bm_formats: [format] }),
    });
  });

  await navigateInApp(page, `/session/${sessionId}/game/${gameId}`);
  await expect(page.getByText(/코트 · 게임 중/).filter({ visible: true })).toBeVisible({
    timeout: 15000,
  });
  await expect(page.getByText('25점 1게임').filter({ visible: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '게임 끝 (코트 아웃)' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  await captureWithMockup(page, {
    name: 'SCR-611',
    title: 'SCR-611 코트 게임 (T-134)',
    mockup: 'BadmintonCourt',
  });
});

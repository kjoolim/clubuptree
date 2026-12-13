import { expect, test, type Page } from '@playwright/test';

import { captureWithMockup } from './compose';
import { anonKey, demoEmail, navigateInApp, pickClub, signIn, supabaseUrl } from './demo';

/**
 * T-138 · FLOW-21 DoD:
 * 체크인 8명 → 자동 매칭 2게임 → 코트 인·점수·아웃 → 수정 권한(체크아웃 전/후·닫힘 후)
 * enqueue 후 session-dispatch Edge 호출. Realtime broadcast는 앱에서 재조회 신호만.
 */

const DEMO_PASSWORD = 'demo-pass-1234';

type AuthSession = { access_token: string; userId: string };

async function login(email: string): Promise<AuthSession> {
  const res = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: anonKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: DEMO_PASSWORD }),
  });
  if (!res.ok) throw new Error(`login ${email}: ${res.status} ${await res.text()}`);
  const json = (await res.json()) as {
    access_token: string;
    user?: { id?: string };
  };
  let userId = json.user?.id;
  if (!userId) {
    const part = String(json.access_token).split('.')[1];
    if (!part) throw new Error(`no uid for ${email}`);
    userId = (JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as { sub: string }).sub;
  }
  return { access_token: json.access_token, userId };
}

async function rpcAs(
  session: AuthSession,
  fn: string,
  body: Record<string, unknown>,
): Promise<unknown> {
  const res = await fetch(`${supabaseUrl}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${session.access_token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`rpc ${fn}: ${res.status} ${await res.text()}`);
  const text = await res.text();
  if (!text) return null;
  return JSON.parse(text) as unknown;
}

async function restGet(session: AuthSession, path: string): Promise<unknown> {
  const res = await fetch(`${supabaseUrl}/rest/v1/${path}`, {
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${session.access_token}`,
    },
  });
  if (!res.ok) throw new Error(`GET ${path}: ${res.status} ${await res.text()}`);
  return res.json() as Promise<unknown>;
}

/** 점수 RPC가 끝난 뒤 라벨이 보여야 한다. 낙관적 표시만 보고 넘어가면 재조회가 점수를 지운다. */
async function clickScore(page: Page, button: string, label: string) {
  const response = page.waitForResponse(
    (res) => res.url().includes('/rpc/update_score') && res.request().method() === 'POST',
    { timeout: 20_000 },
  );
  await page.getByRole('button', { name: button }).click();
  const res = await response;
  if (!res.ok()) throw new Error(`update_score ${res.status()} ${await res.text()}`);
  await expect
    .poll(
      async () =>
        page
          .getByLabel(label)
          .isVisible()
          .catch(() => false),
      { timeout: 20_000 },
    )
    .toBe(true);
}

async function invokeSessionDispatch(session: AuthSession, sessionId: string) {
  const res = await fetch(`${supabaseUrl}/functions/v1/session-dispatch`, {
    method: 'POST',
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${session.access_token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ session_id: sessionId }),
  });
  if (!res.ok) throw new Error(`session-dispatch: ${res.status} ${await res.text()}`);
  return res.json() as Promise<unknown>;
}

test.beforeAll(() => {
  if (!anonKey) throw new Error('SUPABASE_ANON_KEY가 필요해요 (scripts/screens.sh 참고)');
});

test('FLOW-21 체크인8·매칭2·코트·수정 권한', async ({ page }) => {
  const stamp = Date.now() % 100000;
  const clubName = `E2E배드민턴 ${stamp}`;
  const eventTitle = `FLOW21 정기 ${stamp}`;

  const owner = await login(demoEmail(1));
  const memberNs = [2, 3, 4, 5, 6, 7, 8] as const;
  const memberLogins = await Promise.all(
    memberNs.map(async (n) => ({ n, session: await login(demoEmail(n)) })),
  );
  const allIds = [owner.userId, ...memberLogins.map((m) => m.session.userId)];
  expect(allIds.length).toBe(8);

  const clubId = (await rpcAs(owner, 'create_club', {
    p_name: clubName,
    p_sport: 'badminton',
    p_region: null,
    p_country: 'KR',
    p_template: 'event_first',
    p_setup: null,
  })) as string;

  const invite = (await rpcAs(owner, 'create_invite', {
    p_club_id: clubId,
    p_expires_at: null,
    p_max_uses: 20,
  })) as { code: string };

  for (const m of memberLogins) {
    await rpcAs(m.session, 'accept_invite', { p_code: invite.code, p_display_name: null });
  }

  const eventId = (await rpcAs(owner, 'upsert_event', {
    p_event: {
      club_id: clubId,
      title: eventTitle,
      kind: 'regular',
      starts_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    },
  })) as string;

  const sessionId = (await rpcAs(owner, 'open_session', {
    p_payload: {
      event_id: eventId,
      courts: [
        { no: 1, label: '1번', blocked: false },
        { no: 2, label: '2번', blocked: false },
      ],
    },
  })) as string;

  for (const uid of allIds) {
    await rpcAs(owner, 'check_in', { p_session_id: sessionId, p_user_id: uid });
  }

  for (const uid of allIds) {
    await rpcAs(owner, 'enqueue', {
      p_session_id: sessionId,
      p_mode: 'solo',
      p_user_ids: [uid],
      p_game_type: 'any',
    });
  }
  await invokeSessionDispatch(owner, sessionId);

  const games = (await restGet(
    owner,
    `session_games?session_id=eq.${sessionId}&status=eq.called&select=id,court_no,team1,team2,status,source`,
  )) as Array<{
    id: string;
    court_no: number;
    team1: string[];
    team2: string[];
    status: string;
    source: string;
  }>;
  expect(games.length).toBe(2);
  expect(games.every((g) => g.source === 'auto')).toBe(true);

  // bm.called: 본인 알림함만 조회 가능 → 참가자 1명 기준
  const playerEntry =
    memberLogins.find((m) =>
      games.some((g) => g.team1.includes(m.session.userId) || g.team2.includes(m.session.userId)),
    ) ?? memberLogins[0]!;
  const playerGame =
    games.find(
      (g) =>
        g.team1.includes(playerEntry.session.userId) ||
        g.team2.includes(playerEntry.session.userId),
    ) ?? games[0]!;
  const playerNotifs = (await restGet(
    playerEntry.session,
    `notifications?key=eq.bm.called&select=id`,
  )) as unknown[];
  expect(playerNotifs.length).toBeGreaterThanOrEqual(1);

  // ── UI: 보드 호출 2면 (라이트) ──
  await signIn(page, demoEmail(1));
  await pickClub(page, clubName);
  await navigateInApp(page, `/session/${sessionId}`);
  // 운영진은 RPC로 이미 체크인 → BottomActionBar는 '체크아웃'. 호출 카드 a11y: "{{label}} 코트 · 호출 중"
  await expect(page.getByRole('button', { name: '체크아웃' })).toBeVisible({ timeout: 20000 });
  await expect(page.getByRole('button', { name: /코트 · 호출 중/ })).toHaveCount(2, {
    timeout: 15000,
  });
  await captureWithMockup(page, {
    name: 'FLOW-21-board',
    title: 'FLOW-21 게임판 · 호출 2면 (T-138)',
    mockup: 'BadmintonBoard',
  });

  // ── 회원: 코트 인 · 점수 · 아웃 ──
  const playerEmail = demoEmail(playerEntry.n);
  await signIn(page, playerEmail);
  await pickClub(page, clubName);
  await navigateInApp(page, `/session/${sessionId}/game/${playerGame.id}`);

  await expect(page.getByRole('button', { name: '시작' })).toBeVisible({ timeout: 20000 });
  const started = page.waitForResponse(
    (res) => res.url().includes('/rpc/court_start') && res.request().method() === 'POST',
    { timeout: 20_000 },
  );
  await page.getByRole('button', { name: '시작' }).click();
  const startedRes = await started;
  if (!startedRes.ok()) {
    throw new Error(`court_start ${startedRes.status()} ${await startedRes.text()}`);
  }
  await expect(page.getByText(/게임 중/)).toBeVisible({ timeout: 15000 });

  // 낙관적 점수 뒤에 오는 저장·재조회까지 끝난 뒤에 라벨을 확인한다 (FLOW-21)
  await clickScore(page, '1팀 점수 더하기', '1팀 1점');
  await clickScore(page, '1팀 점수 더하기', '1팀 2점');
  await clickScore(page, '2팀 점수 더하기', '2팀 1점');
  await expect
    .poll(
      async () => {
        const t1 = await page
          .getByLabel('1팀 2점')
          .isVisible()
          .catch(() => false);
        const t2 = await page
          .getByLabel('2팀 1점')
          .isVisible()
          .catch(() => false);
        return t1 && t2;
      },
      { timeout: 20000 },
    )
    .toBe(true);

  await captureWithMockup(page, {
    name: 'FLOW-21-court',
    title: 'FLOW-21 코트 인·점수 (T-138)',
    mockup: 'BadmintonCourt',
  });

  await page.getByRole('button', { name: '게임 끝 (코트 아웃)' }).click();
  await expect(page.getByText('최종 점수 확인')).toBeVisible({ timeout: 15_000 });
  const finished = page.waitForResponse(
    (res) => res.url().includes('/rpc/court_finish') && res.request().method() === 'POST',
    { timeout: 20_000 },
  );
  await page.getByRole('button', { name: '확인 후 코트 아웃' }).click();
  const finishedRes = await finished;
  if (!finishedRes.ok()) {
    throw new Error(`court_finish ${finishedRes.status()} ${await finishedRes.text()}`);
  }
  // courtFinish 성공 시 CourtGameScreen이 보드로 replace → finished 화면을 다시 연다
  await expect(page.getByRole('button', { name: '체크아웃' })).toBeVisible({ timeout: 20000 });
  await navigateInApp(page, `/session/${sessionId}/game/${playerGame.id}`);
  await expect(page.getByText(/끝남/)).toBeVisible({ timeout: 15000 });

  // 체크아웃 전: finished 점수도 수정 가능
  const plus1After = page.getByRole('button', { name: '1팀 점수 더하기' });
  await expect(plus1After).toBeEnabled({ timeout: 15_000 });
  await clickScore(page, '1팀 점수 더하기', '1팀 3점');

  // 체크아웃 후: 점수 버튼 비활성 (FR-I09)
  await rpcAs(playerEntry.session, 'check_out', { p_session_id: sessionId, p_user_id: null });
  await page.reload();
  await expect(page.getByText(/끝남/)).toBeVisible({ timeout: 20000 });
  await expect
    .poll(
      async () => {
        const btn = page.getByRole('button', { name: '1팀 점수 더하기' });
        if ((await btn.count()) === 0) return false;
        return btn.isDisabled();
      },
      { timeout: 20_000 },
    )
    .toBe(true);

  // RPC로도 FORBIDDEN
  await expect(
    rpcAs(playerEntry.session, 'update_score', {
      p_game_id: playerGame.id,
      p_scores: [{ t1: 4, t2: 1 }],
      p_format: null,
    }),
  ).rejects.toThrow(/FORBIDDEN/);

  // 게임판 닫힘 → 운영진 사유 수정
  await rpcAs(owner, 'close_session', { p_session_id: sessionId });
  await signIn(page, demoEmail(1));
  await pickClub(page, clubName);
  await navigateInApp(page, `/session/${sessionId}/game/${playerGame.id}`);
  await expect(page.getByText(/끝남/)).toBeVisible({ timeout: 20000 });
  await expect(page.getByRole('button', { name: '1팀 점수 더하기' })).toBeEnabled({
    timeout: 15_000,
  });
  await page.getByRole('button', { name: '1팀 점수 더하기' }).click();
  await expect(page.getByText('점수 수정 사유')).toBeVisible({ timeout: 10000 });
  // 부모 div aria-label="점수 수정 사유"와 겹치지 않게 textbox role로 지정
  await page.getByRole('textbox', { name: '수정 사유' }).fill('점수 입력 실');
  const saved = page.waitForResponse(
    (res) => res.url().includes('/rpc/edit_locked_game') && res.request().method() === 'POST',
    { timeout: 20_000 },
  );
  await page.getByRole('button', { name: '수정 저장' }).click();
  const savedRes = await saved;
  if (!savedRes.ok()) {
    throw new Error(`edit_locked_game ${savedRes.status()} ${await savedRes.text()}`);
  }
  await expect(page.getByText('점수 수정 사유')).toHaveCount(0, { timeout: 15_000 });
});

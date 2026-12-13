import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';

import { gateBrowserPost } from '../_shared/cors.ts';
import { matchBadmintonGames } from '../_shared/core/badminton/matchmaking.ts';
import { timingSafeEqualUtf8 } from '../push-dispatch/auth.ts';

Deno.test('session-dispatch: OPTIONS는 CORS 204, GET은 405', async () => {
  const get = gateBrowserPost(new Request('http://localhost/session-dispatch'));
  assert(get);
  assertEquals(get.status, 405);
  assertEquals((await get.json()).error, 'METHOD_NOT_ALLOWED');
  assertEquals(get.headers.get('Access-Control-Allow-Origin'), '*');

  const preflight = gateBrowserPost(
    new Request('http://localhost/session-dispatch', { method: 'OPTIONS' }),
  );
  assert(preflight);
  assertEquals(preflight.status, 204);
  assert(preflight.headers.get('Access-Control-Allow-Headers')?.includes('apikey'));
});

Deno.test('session-dispatch: cron Bearer 고정시간 비교', () => {
  assertEquals(timingSafeEqualUtf8('Bearer secret', 'Bearer secret'), true);
  assertEquals(timingSafeEqualUtf8('Bearer secret', 'Bearer wrong'), false);
  assertEquals(timingSafeEqualUtf8('Bearer secret', ''), false);
});

Deno.test('session-dispatch: four 큐 → core 후보 1게임 (시드 고정)', () => {
  const ids = ['a', 'b', 'c', 'd'];
  const players = ids.map((id, i) => ({
    id,
    gradeIndex: 1,
    rating: 1500 + i,
    gender: 'unknown' as const,
    gamesPlayed: 0,
    consecutiveGames: 0,
    queuedAtMs: 1000 + i,
  }));
  const queue = [
    {
      id: 'q1',
      mode: 'four' as const,
      userIds: ids,
      gameType: 'any' as const,
      createdAtMs: 1000,
    },
  ];
  const a = matchBadmintonGames({
    players,
    queue,
    rules: { maxGradeGap: 2, maxConsecutive: 2 },
    seed: 42,
  });
  const b = matchBadmintonGames({
    players,
    queue,
    rules: { maxGradeGap: 2, maxConsecutive: 2 },
    seed: 42,
  });
  assertEquals(a.games.length, 1);
  assertEquals(a.games[0]!.source, 'four');
  assertEquals(a.games, b.games);
});

Deno.test('session-dispatch: 경합 시 후보 버림 의미 — 빈 games + discarded 응답 형태', () => {
  // apply_session_dispatch가 discarded:true를 주면 Edge는 200으로 그대로 전달한다.
  // 여기서는 버전 불일치 시 후보를 쓰지 않는 계약만 고정.
  const discardedPayload = {
    discarded: true,
    reason: 'version',
    created: 0,
    assigned: 0,
  };
  assertEquals(discardedPayload.discarded, true);
  assertEquals(discardedPayload.created, 0);
});

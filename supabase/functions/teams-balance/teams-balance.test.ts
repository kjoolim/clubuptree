import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';

import { gateBrowserPost } from '../_shared/cors.ts';
import { balanceTeams, ConstraintConflictError } from '../_shared/core/teams/balance.ts';

Deno.test('teams-balance: 시드 재현', () => {
  const players = [1700, 1650, 1600, 1550, 1500, 1450, 1400, 1350].map((rating, i) => ({
    id: `p${i}`,
    rating,
  }));
  const a = balanceTeams({ players, teamCount: 2, seed: 1 });
  const b = balanceTeams({ players, teamCount: 2, seed: 1 });
  assertEquals(
    a.teams.map((t) => [...t.playerIds].sort()),
    b.teams.map((t) => [...t.playerIds].sort()),
  );
  assertEquals(a.teams[0]!.sum, 6100);
});

Deno.test('teams-balance: CONSTRAINT_CONFLICT', () => {
  const players = [
    { id: 'A', rating: 1500 },
    { id: 'B', rating: 1500 },
    { id: 'C', rating: 1500 },
    { id: 'D', rating: 1500 },
  ];
  let hit = false;
  try {
    balanceTeams({
      players,
      teamCount: 2,
      seed: 1,
      constraints: [
        { type: 'same', players: ['A', 'B'] },
        { type: 'diff', players: ['A', 'B'] },
      ],
    });
  } catch (e) {
    hit = e instanceof ConstraintConflictError;
  }
  assertEquals(hit, true);
});

Deno.test('POST 외 메서드는 METHOD_NOT_ALLOWED, OPTIONS는 CORS 응답', async () => {
  // handler.ts가 쓰는 gateBrowserPost(supabase-js 타입체크를 피하려 직접 검증)
  const get = gateBrowserPost(new Request('http://localhost/teams-balance'));
  assert(get);
  assertEquals(get.status, 405);
  assertEquals((await get.json()).error, 'METHOD_NOT_ALLOWED');
  assertEquals(get.headers.get('Access-Control-Allow-Origin'), '*');
  assert(get.headers.get('Access-Control-Allow-Headers')?.includes('apikey'));

  const preflight = gateBrowserPost(
    new Request('http://localhost/teams-balance', { method: 'OPTIONS' }),
  );
  assert(preflight);
  assertEquals(preflight.status, 204);
  assert(preflight.headers.get('Access-Control-Allow-Headers')?.includes('apikey'));
  assertEquals(preflight.headers.get('Access-Control-Allow-Origin'), '*');
});

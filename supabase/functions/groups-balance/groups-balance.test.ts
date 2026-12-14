import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';

import { gateBrowserPost } from '../_shared/cors.ts';
import {
  balanceTeams,
  ConstraintConflictError,
  expandTeamConstraints,
} from '../_shared/core/teams/balance.ts';
import {
  defaultGroupCount,
  groupsFit,
  resolveGroupHandicaps,
} from '../_shared/core/teams/groupHandicaps.ts';

Deno.test('groups-balance: 12명 3조 same(A,B)', () => {
  const players = Array.from({ length: 12 }, (_, i) => ({
    id: String.fromCharCode(65 + i),
    rating: 36 - i * 2,
  }));
  const r = balanceTeams({
    players,
    teamCount: 3,
    seed: 5,
    maxTeamSize: 4,
    constraints: [{ type: 'same', players: ['A', 'B'] }],
  });
  const teamOf = new Map<string, number>();
  r.teams.forEach((t) => t.playerIds.forEach((id) => teamOf.set(id, t.index)));
  assertEquals(teamOf.get('A'), teamOf.get('B'));
  assertEquals(r.constraintViolations, 0);
});

Deno.test('groups-balance: together 5인 · 조당 4 → CONFLICT', () => {
  const players = ['A', 'B', 'C', 'D', 'E'].map((id, i) => ({ id, rating: 30 - i * 2 }));
  let hit = false;
  try {
    balanceTeams({
      players,
      teamCount: 3,
      seed: 1,
      maxTeamSize: 4,
      constraints: expandTeamConstraints([{ type: 'together', members: ['A', 'B', 'C', 'D', 'E'] }]),
    });
  } catch (e) {
    hit = e instanceof ConstraintConflictError;
  }
  assertEquals(hit, true);
});
Deno.test('groups-balance: 실제 핸디(배치 중은 평균)로 4인 3조 균형', () => {
  const { players, clubAverage } = resolveGroupHandicaps([
    ...[8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28].map((v, i) => ({
      id: `p${i}`,
      value: v,
      provisional: false,
    })),
    { id: 'new', value: null, provisional: true },
  ]);
  assertEquals(clubAverage, 18);
  const r = balanceTeams({
    players,
    teamCount: defaultGroupCount(players.length, 4),
    seed: 3,
    maxTeamSize: 4,
    clubAverage: clubAverage ?? undefined,
  });
  assertEquals(r.teams.length, 3);
  assertEquals(r.spread <= 1, true);
});

Deno.test('groups-balance: 조 수·인원이 맞지 않으면 groupsFit false (VALIDATION_FAILED)', () => {
  assertEquals(groupsFit(13, 3, 4), false);
  assertEquals(groupsFit(40, 10, 4), true);
});

Deno.test('groups-balance: gender_mix 동성 우선이면 혼성 조를 줄인다 (T-055y)', () => {
  const players = Array.from({ length: 8 }, (_, i) => ({
    id: String.fromCharCode(65 + i),
    rating: 36 - i * 2,
    gender: (i < 4 ? 'female' : 'male') as 'female' | 'male',
  }));
  const r = balanceTeams({
    players,
    teamCount: 2,
    seed: 11,
    maxTeamSize: 4,
    constraints: [{ type: 'gender_mix', mode: 'same' }],
  });
  assertEquals(r.genderMixMode, 'same');
  const mixed = r.teams.filter((t) => (t.gender?.male ?? 0) > 0 && (t.gender?.female ?? 0) > 0);
  assertEquals(mixed.length, 0);
  assertEquals(r.constraintViolations, 0);
});

Deno.test('POST 외 메서드는 METHOD_NOT_ALLOWED, OPTIONS는 CORS 응답', async () => {
  // handler.ts가 쓰는 gateBrowserPost(supabase-js 타입체크를 피하려 직접 검증)
  const get = gateBrowserPost(new Request('http://localhost/groups-balance'));
  assert(get);
  assertEquals(get.status, 405);
  assertEquals((await get.json()).error, 'METHOD_NOT_ALLOWED');
  assertEquals(get.headers.get('Access-Control-Allow-Origin'), '*');
  assert(get.headers.get('Access-Control-Allow-Headers')?.includes('apikey'));

  const preflight = gateBrowserPost(
    new Request('http://localhost/groups-balance', { method: 'OPTIONS' }),
  );
  assert(preflight);
  assertEquals(preflight.status, 204);
  assert(preflight.headers.get('Access-Control-Allow-Headers')?.includes('apikey'));
  assertEquals(preflight.headers.get('Access-Control-Allow-Origin'), '*');
});

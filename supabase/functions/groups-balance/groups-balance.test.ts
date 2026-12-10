import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';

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

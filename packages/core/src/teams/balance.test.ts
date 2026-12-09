import { describe, expect, it } from 'vitest';

import {
  balanceTeams,
  ConstraintConflictError,
  type BalancePlayer,
} from './balance.js';

function playersFromRatings(ratings: number[]): BalancePlayer[] {
  return ratings.map((rating, i) => ({
    id: String.fromCharCode(65 + i), // A, B, C...
    rating,
  }));
}

describe('TC-CORE-BAL 자동 편짜기', () => {
  const eight = playersFromRatings([1700, 1650, 1600, 1550, 1500, 1450, 1400, 1350]);

  it('TC-CORE-BAL-01: 8명 2팀 시드1 → 합 6100 균등', () => {
    const r = balanceTeams({ players: eight, teamCount: 2, seed: 1 });
    expect(r.teams).toHaveLength(2);
    expect(r.teams[0]!.sum).toBe(6100);
    expect(r.teams[1]!.sum).toBe(6100);
    expect(r.spread).toBe(0);
  });

  it('TC-CORE-BAL-02: 같은 입력·시드 → 동일 결과', () => {
    const a = balanceTeams({ players: eight, teamCount: 2, seed: 1 });
    const b = balanceTeams({ players: eight, teamCount: 2, seed: 1 });
    expect(a.teams.map((t) => [...t.playerIds].sort())).toEqual(
      b.teams.map((t) => [...t.playerIds].sort()),
    );
  });

  it('TC-CORE-BAL-03: 다른 시드 → 평균 차이 비슷한 수준', () => {
    const a = balanceTeams({ players: eight, teamCount: 2, seed: 1 });
    const b = balanceTeams({ players: eight, teamCount: 2, seed: 99 });
    expect(Math.abs(a.spread - b.spread)).toBeLessThanOrEqual(10);
  });

  it('TC-CORE-BAL-04: same(A,B) → 같은 팀, 위반 0', () => {
    const r = balanceTeams({
      players: eight,
      teamCount: 2,
      seed: 1,
      constraints: [{ type: 'same', players: ['A', 'B'] }],
    });
    const teamOf = new Map<string, number>();
    r.teams.forEach((t) => t.playerIds.forEach((id) => teamOf.set(id, t.index)));
    expect(teamOf.get('A')).toBe(teamOf.get('B'));
    expect(r.constraintViolations).toBe(0);
  });

  it('TC-CORE-BAL-05: diff(A,B)+same(A,C)', () => {
    const r = balanceTeams({
      players: eight,
      teamCount: 2,
      seed: 2,
      constraints: [
        { type: 'diff', players: ['A', 'B'] },
        { type: 'same', players: ['A', 'C'] },
      ],
    });
    const teamOf = new Map<string, number>();
    r.teams.forEach((t) => t.playerIds.forEach((id) => teamOf.set(id, t.index)));
    expect(teamOf.get('A')).toBe(teamOf.get('C'));
    expect(teamOf.get('A')).not.toBe(teamOf.get('B'));
    expect(r.constraintViolations).toBe(0);
  });

  it('TC-CORE-BAL-06: same+diff 모순 → CONSTRAINT_CONFLICT', () => {
    expect(() =>
      balanceTeams({
        players: eight,
        teamCount: 2,
        seed: 1,
        constraints: [
          { type: 'same', players: ['A', 'B'] },
          { type: 'diff', players: ['A', 'B'] },
        ],
      }),
    ).toThrow(ConstraintConflictError);
    try {
      balanceTeams({
        players: eight,
        teamCount: 2,
        seed: 1,
        constraints: [
          { type: 'same', players: ['A', 'B'] },
          { type: 'diff', players: ['A', 'B'] },
        ],
      });
    } catch (e) {
      expect(e).toBeInstanceOf(ConstraintConflictError);
      expect((e as ConstraintConflictError).code).toBe('CONSTRAINT_CONFLICT');
      expect((e as ConstraintConflictError).conflicts.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('TC-CORE-BAL-07: 최근 같은 팀 패널티로 반복 쌍 감소', () => {
    const recentPairs = [
      { a: 'A', b: 'B', count: 3 },
      { a: 'C', b: 'D', count: 3 },
      { a: 'E', b: 'F', count: 3 },
      { a: 'G', b: 'H', count: 3 },
    ];
    const withPenalty = balanceTeams({
      players: eight,
      teamCount: 2,
      seed: 7,
      recentPairs,
      w2: 50,
    });
    const without = balanceTeams({
      players: eight,
      teamCount: 2,
      seed: 7,
      recentPairs,
      w2: 0,
    });
    expect(withPenalty.recentPairHits).toBeLessThanOrEqual(without.recentPairHits);
  });

  it('TC-CORE-BAL-08: 배치 중 선수는 클럽 평균으로 간주', () => {
    const players: BalancePlayer[] = [
      ...playersFromRatings([1600, 1500, 1400, 1300]),
      { id: 'P', rating: 9999, provisional: true },
      { id: 'Q', rating: 1, provisional: true },
    ];
    const r = balanceTeams({
      players,
      teamCount: 2,
      seed: 1,
      clubAverage: 1450,
    });
    // provisional 9999/1이 그대로면 합이 극단적. 클럽 평균이면 합리적 범위
    expect(r.spread).toBeLessThan(200);
  });

  it('TC-CORE-BAL-09: 10명 3팀·9명 2팀 → 인원 차이 ≤1', () => {
    const ten = playersFromRatings([1700, 1650, 1600, 1550, 1500, 1450, 1400, 1350, 1300, 1250]);
    const r3 = balanceTeams({ players: ten, teamCount: 3, seed: 1 });
    const sizes3 = r3.teams.map((t) => t.playerIds.length).sort((a, b) => a - b);
    expect(sizes3[sizes3.length - 1]! - sizes3[0]!).toBeLessThanOrEqual(1);

    const nine = ten.slice(0, 9);
    const r2 = balanceTeams({ players: nine, teamCount: 2, seed: 1 });
    const sizes2 = r2.teams.map((t) => t.playerIds.length);
    expect(Math.max(...sizes2) - Math.min(...sizes2)).toBeLessThanOrEqual(1);
  });

  it('TC-CORE-BAL-10: 11명 조당 최대 4 → 4·4·3, 합 차이 최소화', () => {
    const eleven = playersFromRatings([
      36, 34, 32, 30, 28, 26, 24, 22, 20, 18, 16,
    ]);
    const r = balanceTeams({
      players: eleven,
      teamCount: 3,
      seed: 3,
      maxTeamSize: 4,
    });
    const sizes = r.teams.map((t) => t.playerIds.length).sort((a, b) => b - a);
    expect(sizes).toEqual([4, 4, 3]);
  });

  it('TC-CORE-BAL-11: 40명 4팀 100ms 이내', () => {
    const many = Array.from({ length: 40 }, (_, i) => ({
      id: `p${i}`,
      rating: 1200 + (i % 20) * 25,
    }));
    const t0 = performance.now();
    const r = balanceTeams({ players: many, teamCount: 4, seed: 42 });
    const ms = performance.now() - t0;
    expect(r.teams).toHaveLength(4);
    expect(ms).toBeLessThan(100);
  });
});

function sameChain(ids: string[]) {
  return ids.slice(0, -1).map((id, i) => ({
    type: 'same' as const,
    players: [id, ids[i + 1]!] as [string, string],
  }));
}

describe('TC-CORE-GRP 골프 조편성', () => {
  it('TC-CORE-GRP-01: 12명 3조·4인, same(A,B) → 같은 조·위반 0', () => {
    const twelve = playersFromRatings([
      36, 34, 32, 30, 28, 26, 24, 22, 20, 18, 16, 14,
    ]);
    const r = balanceTeams({
      players: twelve,
      teamCount: 3,
      seed: 5,
      maxTeamSize: 4,
      constraints: [{ type: 'same', players: ['A', 'B'] }],
    });
    expect(r.teams).toHaveLength(3);
    expect(r.teams.every((t) => t.playerIds.length <= 4)).toBe(true);
    const teamOf = new Map<string, number>();
    r.teams.forEach((t) => t.playerIds.forEach((id) => teamOf.set(id, t.index)));
    expect(teamOf.get('A')).toBe(teamOf.get('B'));
    expect(r.constraintViolations).toBe(0);
    expect(r.spread).toBeLessThan(6);
  });

  it('TC-CORE-GRP-02: diff(회장,총무)+fix_team(회장→0)', () => {
    const players: BalancePlayer[] = [
      { id: 'pres', rating: 20 },
      { id: 'treas', rating: 20 },
      ...playersFromRatings([30, 28, 26, 24, 22, 20, 18, 16, 14, 12]),
    ];
    const r = balanceTeams({
      players,
      teamCount: 3,
      seed: 2,
      maxTeamSize: 4,
      constraints: [
        { type: 'diff', players: ['pres', 'treas'] },
        { type: 'fix_team', playerId: 'pres', teamIndex: 0 },
      ],
    });
    const teamOf = new Map<string, number>();
    r.teams.forEach((t) => t.playerIds.forEach((id) => teamOf.set(id, t.index)));
    expect(teamOf.get('pres')).toBe(0);
    expect(teamOf.get('treas')).not.toBe(0);
    expect(r.constraintViolations).toBe(0);
  });

  it('TC-CORE-GRP-03: 함께 5인 chain · 조당 4 → CONSTRAINT_CONFLICT', () => {
    const five = playersFromRatings([36, 32, 28, 24, 20]);
    expect(() =>
      balanceTeams({
        players: five,
        teamCount: 3,
        seed: 1,
        maxTeamSize: 4,
        constraints: sameChain(['A', 'B', 'C', 'D', 'E']),
      }),
    ).toThrow(ConstraintConflictError);
    expect(() =>
      balanceTeams({
        players: five,
        teamCount: 3,
        seed: 1,
        maxTeamSize: 4,
        constraints: [{ type: 'together', members: ['A', 'B', 'C', 'D', 'E'] }],
      }),
    ).toThrow(ConstraintConflictError);
  });

  it('TC-CORE-GRP-04: same(A,B)+diff(A,B) → 충돌 2건', () => {
    const four = playersFromRatings([30, 28, 26, 24]);
    try {
      balanceTeams({
        players: four,
        teamCount: 2,
        seed: 1,
        maxTeamSize: 4,
        constraints: [
          { type: 'same', players: ['A', 'B'] },
          { type: 'diff', players: ['A', 'B'] },
        ],
      });
      expect.fail('should throw');
    } catch (e) {
      expect(e).toBeInstanceOf(ConstraintConflictError);
      const err = e as ConstraintConflictError;
      expect(err.conflicts).toHaveLength(2);
      const types = err.conflicts.map((c) => c.type).sort();
      expect(types).toEqual(['diff', 'same']);
    }
  });

  it('TC-CORE-GRP-05: 11명 4·4·3, 조장 각 조 1명', () => {
    const eleven = playersFromRatings([
      36, 34, 32, 30, 28, 26, 24, 22, 20, 18, 16,
    ]);
    const r = balanceTeams({
      players: eleven,
      teamCount: 3,
      seed: 3,
      maxTeamSize: 4,
      constraints: [
        { type: 'captain', playerId: 'A' },
        { type: 'captain', playerId: 'E' },
        { type: 'captain', playerId: 'K' },
      ],
    });
    const sizes = r.teams.map((t) => t.playerIds.length).sort((a, b) => b - a);
    expect(sizes).toEqual([4, 4, 3]);
    const captainTeams = new Set(Object.keys(r.captainsByTeam).map(Number));
    expect(captainTeams.size).toBe(3);
    expect(r.captainsByTeam[0]).toBe('A');
    expect(r.captainsByTeam[1]).toBe('E');
    expect(r.captainsByTeam[2]).toBe('K');
  });
});

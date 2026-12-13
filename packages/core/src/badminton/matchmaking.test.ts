import { describe, expect, it } from 'vitest';

import {
  gradeIndexOf,
  matchBadmintonGames,
  partitionsOfFour,
  type BmPlayer,
  type BmQueueEntry,
} from './matchmaking.js';

const GRADES = ['S', 'A', 'B', 'C', 'D', '초심', '입문'] as const;

function player(
  id: string,
  opts: Partial<BmPlayer> & Pick<BmPlayer, 'gradeIndex'> = { gradeIndex: 1 },
): BmPlayer {
  return {
    id,
    gradeIndex: opts.gradeIndex,
    rating: opts.rating ?? 1500,
    gender: opts.gender ?? 'male',
    gamesPlayed: opts.gamesPlayed ?? 0,
    consecutiveGames: opts.consecutiveGames ?? 0,
    queuedAtMs: opts.queuedAtMs ?? 0,
  };
}

function solo(id: string, createdAtMs = 0, gameType: BmQueueEntry['gameType'] = 'any'): BmQueueEntry {
  return {
    id: `q-${id}`,
    mode: 'solo',
    userIds: [id],
    gameType,
    createdAtMs,
  };
}

function allIds(games: { team1: string[]; team2: string[] }[]): string[] {
  return games.flatMap((g) => [...g.team1, ...g.team2]).sort();
}

describe('TC-CORE-BM 배드민턴 매칭', () => {
  it('gradeIndexOf: bm_grades 순서', () => {
    expect(gradeIndexOf(GRADES, 'A')).toBe(1);
    expect(gradeIndexOf(GRADES, 'D')).toBe(4);
    expect(gradeIndexOf(GRADES, 'X')).toBe(-1);
  });

  it('partitionsOfFour: 2:2 세 가지', () => {
    expect(partitionsOfFour(['A', 'B', 'C', 'D'])).toHaveLength(3);
  });

  it('TC-CORE-BM-01: solo 4명 같은 급수 → 1게임 2:2', () => {
    const players = ['A', 'B', 'C', 'D'].map((id, i) =>
      player(id, { gradeIndex: 1, queuedAtMs: i }),
    );
    const r = matchBadmintonGames({
      players,
      queue: players.map((p, i) => solo(p.id, i)),
      rules: { maxGradeGap: 2, maxConsecutive: 3 },
      seed: 1,
    });
    expect(r.games).toHaveLength(1);
    expect(r.games[0]!.source).toBe('auto');
    expect(r.games[0]!.team1).toHaveLength(2);
    expect(r.games[0]!.team2).toHaveLength(2);
    expect(allIds(r.games)).toEqual(['A', 'B', 'C', 'D']);
    expect(r.remainingQueueIds).toHaveLength(0);
  });

  it('TC-CORE-BM-02: solo 8명, 게임 수 0×4·2×4 → 게임 수 0인 4명이 먼저', () => {
    const zero = ['A', 'B', 'C', 'D'].map((id, i) =>
      player(id, { gradeIndex: 1, gamesPlayed: 0, queuedAtMs: i }),
    );
    const two = ['E', 'F', 'G', 'H'].map((id, i) =>
      player(id, { gradeIndex: 1, gamesPlayed: 2, queuedAtMs: 10 + i }),
    );
    const players = [...zero, ...two];
    const r = matchBadmintonGames({
      players,
      queue: players.map((p, i) => solo(p.id, i)),
      rules: { maxGradeGap: 2, maxConsecutive: 5 },
      seed: 7,
      maxGames: 1,
    });
    expect(r.games).toHaveLength(1);
    expect(allIds(r.games).sort()).toEqual(['A', 'B', 'C', 'D']);
  });

  it('TC-CORE-BM-03: 급수 A·A·D·D, max_grade_gap 1 → 보류 grade_gap', () => {
    const players = [
      player('A1', { gradeIndex: gradeIndexOf(GRADES, 'A') }),
      player('A2', { gradeIndex: gradeIndexOf(GRADES, 'A'), queuedAtMs: 1 }),
      player('D1', { gradeIndex: gradeIndexOf(GRADES, 'D'), queuedAtMs: 2 }),
      player('D2', { gradeIndex: gradeIndexOf(GRADES, 'D'), queuedAtMs: 3 }),
    ];
    const r = matchBadmintonGames({
      players,
      queue: players.map((p, i) => solo(p.id, i)),
      rules: { maxGradeGap: 1, maxConsecutive: 3 },
      seed: 1,
    });
    expect(r.games).toHaveLength(0);
    expect(r.deferred.some((d) => d.code === 'grade_gap')).toBe(true);
    expect(r.remainingQueueIds).toHaveLength(4);
  });

  it('TC-CORE-BM-04: 같은 날 이미 짝이었던 2명 → 다른 짝으로 우선', () => {
    const players = ['A', 'B', 'C', 'D'].map((id, i) =>
      player(id, { gradeIndex: 1, rating: 1500, queuedAtMs: i }),
    );
    const r = matchBadmintonGames({
      players,
      queue: players.map((p, i) => solo(p.id, i)),
      rules: { maxGradeGap: 2, maxConsecutive: 3 },
      seed: 1,
      history: { partnerCounts: [{ a: 'A', b: 'B', count: 3 }] },
    });
    expect(r.games).toHaveLength(1);
    const g = r.games[0]!;
    const abTogether =
      (g.team1.includes('A') && g.team1.includes('B')) ||
      (g.team2.includes('A') && g.team2.includes('B'));
    expect(abTogether).toBe(false);
  });

  it('TC-CORE-BM-05: pair 1팀 + solo 2명 → 짝 유지, 상대를 solo 2명으로', () => {
    const players = [
      player('P1', { gradeIndex: 1 }),
      player('P2', { gradeIndex: 1, queuedAtMs: 1 }),
      player('S1', { gradeIndex: 1, queuedAtMs: 2 }),
      player('S2', { gradeIndex: 1, queuedAtMs: 3 }),
    ];
    const r = matchBadmintonGames({
      players,
      queue: [
        {
          id: 'q-pair',
          mode: 'pair',
          userIds: ['P1', 'P2'],
          gameType: 'any',
          createdAtMs: 0,
        },
        solo('S1', 1),
        solo('S2', 2),
      ],
      rules: { maxGradeGap: 2, maxConsecutive: 3 },
      seed: 3,
    });
    expect(r.games).toHaveLength(1);
    expect(r.games[0]!.source).toBe('pair');
    const g = r.games[0]!;
    const pairTogether =
      (g.team1.includes('P1') && g.team1.includes('P2')) ||
      (g.team2.includes('P1') && g.team2.includes('P2'));
    expect(pairTogether).toBe(true);
    expect(allIds(r.games).sort()).toEqual(['P1', 'P2', 'S1', 'S2']);
  });

  it('TC-CORE-BM-06: four 1건 → 매칭 없이 그대로 순서 진입', () => {
    const players = ['A', 'B', 'C', 'D'].map((id, i) =>
      player(id, { gradeIndex: 1, queuedAtMs: i }),
    );
    const r = matchBadmintonGames({
      players,
      queue: [
        {
          id: 'q-four',
          mode: 'four',
          userIds: ['A', 'B', 'C', 'D'],
          gameType: 'any',
          createdAtMs: 0,
        },
      ],
      rules: { maxGradeGap: 2, maxConsecutive: 3 },
      seed: 1,
    });
    expect(r.games).toHaveLength(1);
    expect(r.games[0]!.source).toBe('four');
    expect(r.games[0]!.team1).toEqual(['A', 'B']);
    expect(r.games[0]!.team2).toEqual(['C', 'D']);
  });

  it('TC-CORE-BM-07: game_type xd, 남 2·여 2 → 각 팀 남1·여1', () => {
    const players = [
      player('M1', { gradeIndex: 1, gender: 'male' }),
      player('M2', { gradeIndex: 1, gender: 'male', queuedAtMs: 1 }),
      player('F1', { gradeIndex: 1, gender: 'female', queuedAtMs: 2 }),
      player('F2', { gradeIndex: 1, gender: 'female', queuedAtMs: 3 }),
    ];
    const r = matchBadmintonGames({
      players,
      queue: players.map((p, i) => solo(p.id, i, 'xd')),
      rules: { maxGradeGap: 2, maxConsecutive: 3 },
      seed: 11,
    });
    expect(r.games).toHaveLength(1);
    expect(r.games[0]!.gameType).toBe('xd');
    const byId = new Map(players.map((p) => [p.id, p]));
    for (const team of [r.games[0]!.team1, r.games[0]!.team2]) {
      const genders = team.map((id) => byId.get(id)!.gender).sort();
      expect(genders).toEqual(['female', 'male']);
    }
  });

  it('TC-CORE-BM-08: max_consecutive 2, 방금 2연속 → 이번 매칭에서 제외', () => {
    const players = [
      player('A', { gradeIndex: 1, consecutiveGames: 2 }),
      player('B', { gradeIndex: 1, queuedAtMs: 1 }),
      player('C', { gradeIndex: 1, queuedAtMs: 2 }),
      player('D', { gradeIndex: 1, queuedAtMs: 3 }),
      player('E', { gradeIndex: 1, queuedAtMs: 4 }),
    ];
    const r = matchBadmintonGames({
      players,
      queue: players.map((p, i) => solo(p.id, i)),
      rules: { maxGradeGap: 2, maxConsecutive: 2 },
      seed: 1,
    });
    expect(r.deferred.some((d) => d.code === 'consecutive' && d.playerIds.includes('A'))).toBe(
      true,
    );
    expect(allIds(r.games)).not.toContain('A');
    expect(r.games).toHaveLength(1);
    expect(allIds(r.games).sort()).toEqual(['B', 'C', 'D', 'E']);
  });

  it('TC-CORE-BM-09: 분리 조건(A,B) → 같은 팀·상대 모두 아님(기본)', () => {
    const players = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].map((id, i) =>
      player(id, { gradeIndex: 1, rating: 1500, queuedAtMs: i }),
    );
    const r = matchBadmintonGames({
      players,
      queue: players.map((p, i) => solo(p.id, i)),
      rules: { maxGradeGap: 2, maxConsecutive: 5, allowDiffAsOpponents: false },
      seed: 5,
      constraints: [{ type: 'diff', players: ['A', 'B'] }],
      maxGames: 2,
    });
    expect(r.games.length).toBeGreaterThanOrEqual(1);
    for (const g of r.games) {
      const ids = [...g.team1, ...g.team2];
      const both = ids.includes('A') && ids.includes('B');
      expect(both).toBe(false);
    }
  });

  it('TC-CORE-BM-09b: allowDiffAsOpponents → 상대는 허용, 같은 팀만 금지', () => {
    const players = ['A', 'B', 'C', 'D'].map((id, i) =>
      player(id, { gradeIndex: 1, rating: 1500, queuedAtMs: i }),
    );
    const r = matchBadmintonGames({
      players,
      queue: players.map((p, i) => solo(p.id, i)),
      rules: { maxGradeGap: 2, maxConsecutive: 3, allowDiffAsOpponents: true },
      seed: 2,
      constraints: [{ type: 'diff', players: ['A', 'B'] }],
    });
    expect(r.games).toHaveLength(1);
    const g = r.games[0]!;
    const abPartners =
      (g.team1.includes('A') && g.team1.includes('B')) ||
      (g.team2.includes('A') && g.team2.includes('B'));
    expect(abPartners).toBe(false);
    expect(allIds(r.games).sort()).toEqual(['A', 'B', 'C', 'D']);
  });

  it('TC-CORE-BM-10: 같은 입력·시드 → 같은 결과', () => {
    const players = ['A', 'B', 'C', 'D', 'E', 'F'].map((id, i) =>
      player(id, {
        gradeIndex: 1,
        rating: 1400 + i * 20,
        queuedAtMs: i,
      }),
    );
    const input = {
      players,
      queue: players.map((p, i) => solo(p.id, i)),
      rules: { maxGradeGap: 2, maxConsecutive: 5 },
      seed: 42,
      maxGames: 1,
    };
    const a = matchBadmintonGames(input);
    const b = matchBadmintonGames(input);
    expect(a).toEqual(b);
  });

  it('TC-CORE-BM-11: solo 3명 → 게임 없음(대기)', () => {
    const players = ['A', 'B', 'C'].map((id, i) =>
      player(id, { gradeIndex: 1, queuedAtMs: i }),
    );
    const r = matchBadmintonGames({
      players,
      queue: players.map((p, i) => solo(p.id, i)),
      rules: { maxGradeGap: 2, maxConsecutive: 3 },
      seed: 1,
    });
    expect(r.games).toHaveLength(0);
    expect(r.deferred.some((d) => d.code === 'insufficient')).toBe(true);
    expect(r.remainingQueueIds).toHaveLength(3);
  });

  it('TC-CORE-BM-12: 팀 실력 합 차이 → 후보 중 차이 최소 조합', () => {
    // 1500,1500,1700,1300 → 최적은 1500+1500 vs 1700+1300 (diff 0)
    // 또는 1500+1700 vs 1500+1300 (diff 400) 등
    const players = [
      player('A', { gradeIndex: 1, rating: 1500, queuedAtMs: 0 }),
      player('B', { gradeIndex: 1, rating: 1500, queuedAtMs: 1 }),
      player('C', { gradeIndex: 1, rating: 1700, queuedAtMs: 2 }),
      player('D', { gradeIndex: 1, rating: 1300, queuedAtMs: 3 }),
    ];
    const r = matchBadmintonGames({
      players,
      queue: players.map((p, i) => solo(p.id, i)),
      rules: { maxGradeGap: 2, maxConsecutive: 3 },
      seed: 1,
    });
    expect(r.games).toHaveLength(1);
    const g = r.games[0]!;
    const byId = new Map(players.map((p) => [p.id, p]));
    const sum = (t: [string, string]) =>
      (byId.get(t[0])?.rating ?? 0) + (byId.get(t[1])?.rating ?? 0);
    expect(Math.abs(sum(g.team1) - sum(g.team2))).toBe(0);
  });

  it('함께(same) 조건이면 같은 팀', () => {
    const players = ['A', 'B', 'C', 'D'].map((id, i) =>
      player(id, { gradeIndex: 1, rating: 1500, queuedAtMs: i }),
    );
    const r = matchBadmintonGames({
      players,
      queue: players.map((p, i) => solo(p.id, i)),
      rules: { maxGradeGap: 2, maxConsecutive: 3 },
      seed: 9,
      constraints: [{ type: 'same', players: ['A', 'B'] }],
    });
    expect(r.games).toHaveLength(1);
    const g = r.games[0]!;
    const together =
      (g.team1.includes('A') && g.team1.includes('B')) ||
      (g.team2.includes('A') && g.team2.includes('B'));
    expect(together).toBe(true);
  });

  it('solo game_type 충돌 → game_type 보류', () => {
    const players = ['A', 'B', 'C', 'D'].map((id, i) =>
      player(id, { gradeIndex: 1, gender: 'male', queuedAtMs: i }),
    );
    const r = matchBadmintonGames({
      players,
      queue: [
        solo('A', 0, 'md'),
        solo('B', 1, 'wd'),
        solo('C', 2, 'md'),
        solo('D', 3, 'md'),
      ],
      rules: { maxGradeGap: 2, maxConsecutive: 3 },
      seed: 1,
    });
    expect(r.games).toHaveLength(0);
    expect(r.deferred.some((d) => d.code === 'game_type')).toBe(true);
  });

  it('same+diff 모순으로 4명 불가 → constraint 보류', () => {
    const players = ['A', 'B', 'C', 'D'].map((id, i) =>
      player(id, { gradeIndex: 1, rating: 1500, queuedAtMs: i }),
    );
    const r = matchBadmintonGames({
      players,
      queue: players.map((p, i) => solo(p.id, i)),
      rules: { maxGradeGap: 2, maxConsecutive: 3 },
      seed: 1,
      constraints: [
        { type: 'same', players: ['A', 'B'] },
        { type: 'diff', players: ['A', 'B'] },
      ],
    });
    expect(r.games).toHaveLength(0);
    expect(r.deferred.some((d) => d.code === 'constraint')).toBe(true);
  });

  it('pair + pair → source pair', () => {
    const players = ['A', 'B', 'C', 'D'].map((id, i) =>
      player(id, { gradeIndex: 1, queuedAtMs: i }),
    );
    const r = matchBadmintonGames({
      players,
      queue: [
        {
          id: 'q-p1',
          mode: 'pair',
          userIds: ['A', 'B'],
          gameType: 'any',
          createdAtMs: 0,
        },
        {
          id: 'q-p2',
          mode: 'pair',
          userIds: ['C', 'D'],
          gameType: 'any',
          createdAtMs: 1,
        },
      ],
      rules: { maxGradeGap: 2, maxConsecutive: 3 },
      seed: 1,
    });
    expect(r.games).toHaveLength(1);
    expect(r.games[0]!.source).toBe('pair');
    expect(r.games[0]!.team1).toEqual(['A', 'B']);
    expect(r.games[0]!.team2).toEqual(['C', 'D']);
  });

  it('four + 연속 제한 초과 → consecutive 보류', () => {
    const players = [
      player('A', { gradeIndex: 1, consecutiveGames: 2 }),
      player('B', { gradeIndex: 1 }),
      player('C', { gradeIndex: 1 }),
      player('D', { gradeIndex: 1 }),
    ];
    const r = matchBadmintonGames({
      players,
      queue: [
        {
          id: 'q-four',
          mode: 'four',
          userIds: ['A', 'B', 'C', 'D'],
          gameType: 'any',
          createdAtMs: 0,
        },
      ],
      rules: { maxGradeGap: 2, maxConsecutive: 2 },
      seed: 1,
    });
    expect(r.games).toHaveLength(0);
    expect(r.deferred.some((d) => d.code === 'consecutive')).toBe(true);
  });

  it('md 4남 매칭', () => {
    const players = ['A', 'B', 'C', 'D'].map((id, i) =>
      player(id, { gradeIndex: 1, gender: 'male', queuedAtMs: i }),
    );
    const r = matchBadmintonGames({
      players,
      queue: players.map((p, i) => solo(p.id, i, 'md')),
      rules: { maxGradeGap: 2, maxConsecutive: 3 },
      seed: 1,
    });
    expect(r.games).toHaveLength(1);
    expect(r.games[0]!.gameType).toBe('md');
  });

  it('wd 성별 불일치 → game_type 보류', () => {
    const players = [
      player('A', { gradeIndex: 1, gender: 'female' }),
      player('B', { gradeIndex: 1, gender: 'female', queuedAtMs: 1 }),
      player('C', { gradeIndex: 1, gender: 'female', queuedAtMs: 2 }),
      player('D', { gradeIndex: 1, gender: 'male', queuedAtMs: 3 }),
    ];
    const r = matchBadmintonGames({
      players,
      queue: players.map((p, i) => solo(p.id, i, 'wd')),
      rules: { maxGradeGap: 2, maxConsecutive: 3 },
      seed: 1,
    });
    expect(r.games).toHaveLength(0);
    expect(r.deferred.some((d) => d.code === 'game_type')).toBe(true);
  });

  it('대기 시간 우선: 게임 수 같으면 먼저 줄 선 사람', () => {
    const early = ['A', 'B', 'C', 'D'].map((id, i) =>
      player(id, { gradeIndex: 1, gamesPlayed: 0, queuedAtMs: i }),
    );
    const late = ['E', 'F', 'G', 'H'].map((id, i) =>
      player(id, { gradeIndex: 1, gamesPlayed: 0, queuedAtMs: 100 + i }),
    );
    const players = [...early, ...late];
    const r = matchBadmintonGames({
      players,
      queue: players.map((p, i) => solo(p.id, p.queuedAtMs)),
      rules: { maxGradeGap: 2, maxConsecutive: 5 },
      seed: 3,
      maxGames: 1,
    });
    expect(allIds(r.games).sort()).toEqual(['A', 'B', 'C', 'D']);
  });

  it('four 급수 차 초과 → grade_gap', () => {
    const players = [
      player('A', { gradeIndex: 1 }),
      player('B', { gradeIndex: 1 }),
      player('C', { gradeIndex: 4 }),
      player('D', { gradeIndex: 4 }),
    ];
    const r = matchBadmintonGames({
      players,
      queue: [
        {
          id: 'q-four',
          mode: 'four',
          userIds: ['A', 'B', 'C', 'D'],
          gameType: 'any',
          createdAtMs: 0,
        },
      ],
      rules: { maxGradeGap: 1, maxConsecutive: 3 },
      seed: 1,
    });
    expect(r.games).toHaveLength(0);
    expect(r.deferred.some((d) => d.code === 'grade_gap')).toBe(true);
  });

  it('four md인데 여성 포함 → game_type', () => {
    const players = [
      player('M1', { gradeIndex: 1, gender: 'male' }),
      player('M2', { gradeIndex: 1, gender: 'male' }),
      player('M3', { gradeIndex: 1, gender: 'male' }),
      player('F1', { gradeIndex: 1, gender: 'female' }),
    ];
    const r = matchBadmintonGames({
      players,
      queue: [
        {
          id: 'q-four',
          mode: 'four',
          userIds: ['M1', 'M2', 'M3', 'F1'],
          gameType: 'md',
          createdAtMs: 0,
        },
      ],
      rules: { maxGradeGap: 2, maxConsecutive: 3 },
      seed: 1,
    });
    expect(r.games).toHaveLength(0);
    expect(r.deferred.some((d) => d.code === 'game_type')).toBe(true);
  });

  it('pair+여러 solo: 게임 수·대기·비용으로 상대 선택', () => {
    const players = [
      player('P1', { gradeIndex: 1, rating: 1500 }),
      player('P2', { gradeIndex: 1, rating: 1500 }),
      player('S1', { gradeIndex: 1, gamesPlayed: 2, rating: 1400, queuedAtMs: 10 }),
      player('S2', { gradeIndex: 1, gamesPlayed: 0, rating: 1500, queuedAtMs: 20 }),
      player('S3', { gradeIndex: 1, gamesPlayed: 0, rating: 1500, queuedAtMs: 30 }),
      player('S4', { gradeIndex: 1, gamesPlayed: 0, rating: 1700, queuedAtMs: 40 }),
    ];
    const r = matchBadmintonGames({
      players,
      queue: [
        {
          id: 'q-pair',
          mode: 'pair',
          userIds: ['P1', 'P2'],
          gameType: 'any',
          createdAtMs: 0,
        },
        solo('S1', 1),
        solo('S2', 2),
        solo('S3', 3),
        solo('S4', 4),
      ],
      rules: { maxGradeGap: 2, maxConsecutive: 5 },
      seed: 1,
    });
    expect(r.games).toHaveLength(1);
    expect(r.games[0]!.source).toBe('pair');
    // 게임 수 0인 S2·S3가 우선(실력 합도 균형)
    expect([...r.games[0]!.team2].sort()).toEqual(['S2', 'S3']);
  });

  it('four xd 팀 구성 실패 → game_type', () => {
    const players = [
      player('M1', { gradeIndex: 1, gender: 'male' }),
      player('M2', { gradeIndex: 1, gender: 'male' }),
      player('F1', { gradeIndex: 1, gender: 'female' }),
      player('F2', { gradeIndex: 1, gender: 'female' }),
    ];
    // 남남 vs 여여 — xd 팀 규칙 위반
    const r = matchBadmintonGames({
      players,
      queue: [
        {
          id: 'q-four',
          mode: 'four',
          userIds: ['M1', 'M2', 'F1', 'F2'],
          gameType: 'xd',
          createdAtMs: 0,
        },
      ],
      rules: { maxGradeGap: 2, maxConsecutive: 3 },
      seed: 1,
    });
    expect(r.games).toHaveLength(0);
    expect(r.deferred.some((d) => d.code === 'game_type')).toBe(true);
  });

  it('four 분리 조건 위반 → constraint', () => {
    const players = ['A', 'B', 'C', 'D'].map((id) => player(id, { gradeIndex: 1 }));
    const r = matchBadmintonGames({
      players,
      queue: [
        {
          id: 'q-four',
          mode: 'four',
          userIds: ['A', 'B', 'C', 'D'],
          gameType: 'any',
          createdAtMs: 0,
        },
      ],
      rules: { maxGradeGap: 2, maxConsecutive: 3 },
      seed: 1,
      constraints: [{ type: 'diff', players: ['A', 'B'] }],
    });
    expect(r.games).toHaveLength(0);
    expect(r.deferred.some((d) => d.code === 'constraint')).toBe(true);
  });

  it('pair+solo 급수 차로 상대 불가', () => {
    const players = [
      player('P1', { gradeIndex: 1 }),
      player('P2', { gradeIndex: 1 }),
      player('S1', { gradeIndex: 4, queuedAtMs: 2 }),
      player('S2', { gradeIndex: 4, queuedAtMs: 3 }),
    ];
    const r = matchBadmintonGames({
      players,
      queue: [
        {
          id: 'q-pair',
          mode: 'pair',
          userIds: ['P1', 'P2'],
          gameType: 'any',
          createdAtMs: 0,
        },
        solo('S1', 1),
        solo('S2', 2),
      ],
      rules: { maxGradeGap: 1, maxConsecutive: 3 },
      seed: 1,
    });
    expect(r.games).toHaveLength(0);
  });

  it('partitionsOfFour: 팀 순서 정규화(스왑 분기)', () => {
    const parts = partitionsOfFour(['D', 'C', 'B', 'A']);
    expect(parts).toHaveLength(3);
    for (const p of parts) {
      expect(p.team1[0] < p.team2[0] || p.team1[0] === p.team2[0]).toBe(true);
    }
  });

  it('같은 게임 수·다른 대기 → 여러 후보 중 선택', () => {
    // A·B(초급)는 뒤 인원(급수 2)과 갭 초과 → EFGH만 유효
    const players = [
      player('A', { gradeIndex: 0, gamesPlayed: 0, queuedAtMs: 0 }),
      player('B', { gradeIndex: 0, gamesPlayed: 0, queuedAtMs: 1 }),
      player('C', { gradeIndex: 5, gamesPlayed: 0, queuedAtMs: 2 }),
      player('D', { gradeIndex: 5, gamesPlayed: 0, queuedAtMs: 3 }),
      player('E', { gradeIndex: 2, gamesPlayed: 0, queuedAtMs: 4 }),
      player('F', { gradeIndex: 2, gamesPlayed: 0, queuedAtMs: 5 }),
      player('G', { gradeIndex: 2, gamesPlayed: 0, queuedAtMs: 6 }),
      player('H', { gradeIndex: 2, gamesPlayed: 0, queuedAtMs: 7 }),
    ];
    const r = matchBadmintonGames({
      players,
      queue: players.map((p, i) => solo(p.id, i)),
      rules: { maxGradeGap: 1, maxConsecutive: 5 },
      seed: 2,
      maxGames: 1,
    });
    expect(r.games).toHaveLength(1);
    expect(allIds(r.games).sort()).toEqual(['E', 'F', 'G', 'H']);
  });

  it('pair 연속 제한이면 솔로만으로 매칭하지 않음', () => {
    const players = [
      player('P1', { gradeIndex: 1, consecutiveGames: 2 }),
      player('P2', { gradeIndex: 1, consecutiveGames: 0 }),
      player('S1', { gradeIndex: 1, queuedAtMs: 2 }),
      player('S2', { gradeIndex: 1, queuedAtMs: 3 }),
    ];
    const r = matchBadmintonGames({
      players,
      queue: [
        {
          id: 'q-pair',
          mode: 'pair',
          userIds: ['P1', 'P2'],
          gameType: 'any',
          createdAtMs: 0,
        },
        solo('S1', 1),
        solo('S2', 2),
      ],
      rules: { maxGradeGap: 2, maxConsecutive: 2 },
      seed: 1,
    });
    expect(r.games).toHaveLength(0);
    expect(r.deferred.some((d) => d.code === 'consecutive')).toBe(true);
  });
});

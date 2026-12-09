import { describe, expect, it } from 'vitest';

import {
  combineNineHoleDifferentials,
  computeClubHandicap,
  handicapFromDifferentials,
  roundDifferential,
  whsSelection,
  type GolfRoundInput,
} from './handicap.js';

function seq(diffs: number[], kind: 'screen' | 'field' = 'screen'): GolfRoundInput[] {
  return diffs.map((d, i) => ({
    playedAt: `2024-01-${String(i + 1).padStart(2, '0')}T00:00:00Z`,
    kind,
    holes: 18 as const,
    gross: 72 + d,
    par: 72,
  }));
}

describe('TC-CORE-HCP 골프 클럽 핸디캡 (04 §5.2)', () => {
  it('TC-CORE-HCP-01: 2라운드 → 배치 중(null)', () => {
    expect(handicapFromDifferentials([16, 20])).toBeNull();
    expect(computeClubHandicap(seq([16, 20]), 'screen').provisional).toBe(true);
    expect(computeClubHandicap(seq([16, 20]), 'screen').value).toBeNull();
  });

  it('TC-CORE-HCP-02: 3라운드 → 최저 1개 − 2.0 = 14.0', () => {
    expect(handicapFromDifferentials([16, 20, 18])).toBe(14);
  });

  it('TC-CORE-HCP-03: 5라운드 → 최저 1개 = 15.0', () => {
    expect(handicapFromDifferentials([16, 20, 18, 22, 15])).toBe(15);
  });

  it('TC-CORE-HCP-04: 6라운드 → 최저 2개 평균 − 1.0 = 14.5', () => {
    expect(handicapFromDifferentials([16, 20, 18, 22, 15, 19])).toBe(14.5);
  });

  it('TC-CORE-HCP-05: 8라운드 → 최저 2개 평균 = 14.5', () => {
    expect(handicapFromDifferentials([16, 20, 18, 22, 15, 19, 14, 21])).toBe(14.5);
  });

  it('TC-CORE-HCP-06: 20라운드 10~29 → 최저 8개 평균 = 13.5', () => {
    const diffs = Array.from({ length: 20 }, (_, i) => 10 + i); // 10..29
    // 최저 8: 10..17 평균 = 13.5
    expect(handicapFromDifferentials(diffs)).toBe(13.5);
  });

  it('TC-CORE-HCP-07: 25라운드 — 최근 20개만 (앞 5개는 5점, 뒤 20개는 20~39)', () => {
    const early = Array.from({ length: 5 }, () => 5);
    const later = Array.from({ length: 20 }, (_, i) => 20 + i); // 20..39
    const diffs = [...early, ...later];
    // 최근 20 = 20..39, 최저 8 = 20..27 평균 = 23.5
    expect(handicapFromDifferentials(diffs)).toBe(23.5);
  });

  it('TC-CORE-HCP-08: 9홀 2개 → 18홀 1개 차이값 18', () => {
    const rounds: GolfRoundInput[] = [
      {
        playedAt: '2024-01-01T00:00:00Z',
        kind: 'screen',
        holes: 9,
        gross: 44,
        par: 36,
      },
      {
        playedAt: '2024-01-02T00:00:00Z',
        kind: 'screen',
        holes: 9,
        gross: 46,
        par: 36,
      },
      // 배치 중 해소용 추가 18홀 2개
      {
        playedAt: '2024-01-03T00:00:00Z',
        kind: 'screen',
        holes: 18,
        gross: 90,
        par: 72,
      },
      {
        playedAt: '2024-01-04T00:00:00Z',
        kind: 'screen',
        holes: 18,
        gross: 92,
        par: 72,
      },
    ];
    const combined = combineNineHoleDifferentials([
      { playedAt: 1, differential: 8 },
      { playedAt: 2, differential: 10 },
    ]);
    expect(combined).toEqual([18]);
    const r = computeClubHandicap(rounds, 'screen');
    // 18홀 환산 3개: 18, 18, 20 → 최저1 −2 = 16
    expect(r.differentials).toEqual([18, 18, 20]);
    expect(r.value).toBe(16);
  });

  it('TC-CORE-HCP-09: 9홀 1개만 → 합산 대기, 라운드 수에 포함 안 됨', () => {
    const rounds: GolfRoundInput[] = [
      {
        playedAt: '2024-01-01T00:00:00Z',
        kind: 'screen',
        holes: 9,
        gross: 44,
        par: 36,
      },
      ...seq([16, 20]),
    ];
    const r = computeClubHandicap(rounds, 'screen');
    expect(r.differentials).toEqual([16, 20]);
    expect(r.value).toBeNull();
  });

  it('TC-CORE-HCP-10: 스크린·필드 분리', () => {
    const rounds: GolfRoundInput[] = [
      ...seq([16, 20, 18, 22, 15], 'screen'),
      ...seq([10, 12, 14], 'field'),
    ];
    expect(computeClubHandicap(rounds, 'screen').value).toBe(15);
    expect(computeClubHandicap(rounds, 'field').value).toBe(8); // 최저1 −2 = 10-2
  });

  it('TC-CORE-HCP-11: usesLocalRules=false면 멀리건 라운드 제외', () => {
    const rounds: GolfRoundInput[] = [
      ...seq([16, 20, 18]),
      {
        playedAt: '2024-02-01T00:00:00Z',
        kind: 'screen',
        holes: 18,
        gross: 80,
        par: 72,
        usedLocalRules: true,
      },
      {
        playedAt: '2024-02-02T00:00:00Z',
        kind: 'screen',
        holes: 18,
        gross: 87,
        par: 72,
        usedLocalRules: true,
      },
    ];
    // 제외 후 3개만 → 14.0
    expect(computeClubHandicap(rounds, 'screen', { usesLocalRules: false }).value).toBe(14);
    // 포함 시 5개 → 최저1 = 16? diffs 16,20,18,8,15 → 최저 8
    expect(computeClubHandicap(rounds, 'screen', { usesLocalRules: true }).value).toBe(8);
  });

  it('TC-CORE-HCP-12: course_rating·slope → WHS 공식', () => {
    // (113/113) × (90 − 72) = 18
    expect(
      roundDifferential({ gross: 90, par: 72, courseRating: 72, slopeRating: 113 }),
    ).toBe(18);
    // (113/130) × (90 − 72) ≈ 15.646…
    expect(
      roundDifferential({ gross: 90, par: 72, courseRating: 72, slopeRating: 130 }),
    ).toBeCloseTo((113 / 130) * 18, 5);
  });

  it('TC-CORE-HCP-13: WHS 표 경계 (개수·보정)', () => {
    const cases: { n: number; count: number; adj: number }[] = [
      { n: 3, count: 1, adj: -2 },
      { n: 4, count: 1, adj: -1 },
      { n: 5, count: 1, adj: 0 },
      { n: 6, count: 2, adj: -1 },
      { n: 7, count: 2, adj: 0 },
      { n: 8, count: 2, adj: 0 },
      { n: 9, count: 3, adj: 0 },
      { n: 11, count: 3, adj: 0 },
      { n: 12, count: 4, adj: 0 },
      { n: 14, count: 4, adj: 0 },
      { n: 15, count: 5, adj: 0 },
      { n: 16, count: 5, adj: 0 },
      { n: 17, count: 6, adj: 0 },
      { n: 18, count: 6, adj: 0 },
      { n: 19, count: 7, adj: 0 },
      { n: 20, count: 8, adj: 0 },
    ];
    for (const c of cases) {
      expect(whsSelection(c.n)).toEqual({ count: c.count, adjustment: c.adj });
      // 차이값 모두 10 → 결과 = 10 + adj
      const diffs = Array.from({ length: c.n }, () => 10);
      expect(handicapFromDifferentials(diffs)).toBe(round1Expected(10 + c.adj));
    }
    expect(whsSelection(0)).toBeNull();
    expect(whsSelection(1)).toBeNull();
    expect(whsSelection(2)).toBeNull();
  });
});

function round1Expected(n: number): number {
  return Math.round(n * 10) / 10;
}

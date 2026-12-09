import { describe, expect, it } from 'vitest';

import {
  eloDelta,
  eloK,
  expectedScore,
  marginWeight,
  marginWeightFromSets,
  round1,
  teamAverage,
} from './elo.js';

describe('TC-CORE-ELO 족구 Elo (04 §5.2)', () => {
  it('TC-CORE-ELO-01: 1500 vs 1500 승 K24 → +12.0 / 패 −12.0', () => {
    expect(eloDelta({ teamAvgUs: 1500, teamAvgThem: 1500, won: true, gamesPlayed: 10 })).toBe(12);
    expect(eloDelta({ teamAvgUs: 1500, teamAvgThem: 1500, won: false, gamesPlayed: 10 })).toBe(-12);
  });

  it('TC-CORE-ELO-02: 1600 vs 1400 승 K24 → +5.8', () => {
    expect(eloDelta({ teamAvgUs: 1600, teamAvgThem: 1400, won: true, gamesPlayed: 10 })).toBe(5.8);
  });

  it('TC-CORE-ELO-03: 1400 vs 1600 승 K24 → +18.2', () => {
    expect(eloDelta({ teamAvgUs: 1400, teamAvgThem: 1600, won: true, gamesPlayed: 10 })).toBe(18.2);
  });

  it('TC-CORE-ELO-04: 1500 vs 1500 승 games=9 → K40 +20.0', () => {
    expect(eloDelta({ teamAvgUs: 1500, teamAvgThem: 1500, won: true, gamesPlayed: 9 })).toBe(20);
  });

  it('TC-CORE-ELO-05: 같은 팀 배치(K40)·일반(K24) 패배', () => {
    expect(eloDelta({ teamAvgUs: 1500, teamAvgThem: 1500, won: false, gamesPlayed: 0 })).toBe(-20);
    expect(eloDelta({ teamAvgUs: 1500, teamAvgThem: 1500, won: false, gamesPlayed: 10 })).toBe(-12);
  });

  it('TC-CORE-ELO-06: 세트 가중 0.6167 → ±7.4', () => {
    const w = marginWeightFromSets(
      [
        { us: 15, them: 12 },
        { us: 13, them: 15 },
        { us: 15, them: 9 },
      ],
      15,
      2,
    );
    expect(round1(w)).toBe(0.6); // 0.6166… → 표시용; 실제 Δ는 정밀 가중 사용
    expect(w).toBeCloseTo(0.6166666667, 5);
    expect(
      eloDelta({
        teamAvgUs: 1500,
        teamAvgThem: 1500,
        won: true,
        gamesPlayed: 10,
        marginWeight: w,
      }),
    ).toBe(7.4);
    expect(
      eloDelta({
        teamAvgUs: 1500,
        teamAvgThem: 1500,
        won: false,
        gamesPlayed: 10,
        marginWeight: w,
      }),
    ).toBe(-7.4);
  });

  it('TC-CORE-ELO-07: 세트 득실 합 ≥ 기준 → 가중 상한 1.0', () => {
    expect(
      marginWeightFromSets(
        [
          { us: 15, them: 0 },
          { us: 15, them: 0 },
        ],
        15,
        2,
      ),
    ).toBe(1);
  });

  it('TC-CORE-ELO-08: 3인·4인 혼합 평균', () => {
    const us = teamAverage([1400, 1500, 1600]);
    const them = teamAverage([1450, 1550, 1500, 1500]);
    expect(us).toBe(1500);
    expect(them).toBe(1500);
    expect(eloDelta({ teamAvgUs: us, teamAvgThem: them, won: true, gamesPlayed: 10 })).toBe(12);
  });

  it('TC-CORE-ELO-09: 반올림 소수 첫째 · 같은 K 대칭', () => {
    const win = eloDelta({ teamAvgUs: 1600, teamAvgThem: 1400, won: true, gamesPlayed: 10 });
    const loss = eloDelta({ teamAvgUs: 1400, teamAvgThem: 1600, won: false, gamesPlayed: 10 });
    expect(win).toBe(5.8);
    expect(loss).toBe(-5.8);
    expect(win + loss).toBe(0);
  });

  it('games < 10 이면 K=40', () => {
    expect(eloK(0)).toBe(40);
    expect(eloK(9)).toBe(40);
    expect(eloK(10)).toBe(24);
  });

  it('E_us 경계', () => {
    expect(expectedScore(1000, 2000)).toBeLessThan(0.01);
    expect(expectedScore(2000, 1000)).toBeGreaterThan(0.99);
  });

  it('marginWeight 직접 입력', () => {
    expect(marginWeight({ setPointDiffSum: 0, pointsPerSet: 15, setsToWin: 2 })).toBe(0.5);
    expect(marginWeight({ setPointDiffSum: 30, pointsPerSet: 15, setsToWin: 2 })).toBe(1);
  });
});

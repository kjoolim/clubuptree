import { describe, expect, it } from 'vitest';

import { eloDelta, eloK, expectedScore, marginWeight, round1, teamAverage } from './elo.js';

describe('TC-CORE-ELO 족구 Elo (04 §5.2 벡터)', () => {
  it('동점 평균 1500 승 K24 → +12.0', () => {
    expect(eloDelta({ teamAvgUs: 1500, teamAvgThem: 1500, won: true, gamesPlayed: 10 })).toBe(12);
  });

  it('1600 vs 1400 승 K24 → +5.8', () => {
    expect(eloDelta({ teamAvgUs: 1600, teamAvgThem: 1400, won: true, gamesPlayed: 10 })).toBe(5.8);
  });

  it('1400 vs 1600 승 K24 → +18.2', () => {
    expect(eloDelta({ teamAvgUs: 1400, teamAvgThem: 1600, won: true, gamesPlayed: 10 })).toBe(18.2);
  });

  it('동점 1500 승 K40 → +20.0', () => {
    expect(eloDelta({ teamAvgUs: 1500, teamAvgThem: 1500, won: true, gamesPlayed: 0 })).toBe(20);
  });

  it('패배 Δ는 음수', () => {
    expect(eloDelta({ teamAvgUs: 1500, teamAvgThem: 1500, won: false, gamesPlayed: 10 })).toBe(-12);
  });

  it('games < 10 이면 K=40', () => {
    expect(eloK(0)).toBe(40);
    expect(eloK(9)).toBe(40);
    expect(eloK(10)).toBe(24);
  });

  it('E_us 경계: 큰 차이', () => {
    expect(expectedScore(1000, 2000)).toBeLessThan(0.01);
    expect(expectedScore(2000, 1000)).toBeGreaterThan(0.99);
  });

  it('margin_weight 0~1', () => {
    expect(marginWeight({ setPointDiffSum: 0, pointsPerSet: 15, setsToWin: 2 })).toBe(0.5);
    expect(marginWeight({ setPointDiffSum: 30, pointsPerSet: 15, setsToWin: 2 })).toBe(1);
    expect(marginWeight({ setPointDiffSum: 15, pointsPerSet: 15, setsToWin: 2 })).toBe(0.75);
  });

  it('가중치 적용 Δ', () => {
    const base = eloDelta({ teamAvgUs: 1500, teamAvgThem: 1500, won: true, gamesPlayed: 10 });
    const half = eloDelta({
      teamAvgUs: 1500,
      teamAvgThem: 1500,
      won: true,
      gamesPlayed: 10,
      marginWeight: 0.5,
    });
    expect(half).toBe(round1(base * 0.5));
  });

  it('teamAverage', () => {
    expect(teamAverage([1400, 1600])).toBe(1500);
    expect(() => teamAverage([])).toThrow();
  });
});

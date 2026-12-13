import { describe, expect, it } from 'vitest';

import {
  DEFAULT_XP_RULES,
  applyXpAward,
  buildLevelThresholds,
  hasFourWeekAttendanceStreak,
  levelFromXp,
  xpRequiredForLevel,
} from './xp.js';

const thresholds = buildLevelThresholds();

describe('TC-CORE-XP XP·레벨 (08 §3.4)', () => {
  it('시드 규칙 금액·일일 한도가 PRD와 같다', () => {
    const byKey = Object.fromEntries(DEFAULT_XP_RULES.map((r) => [r.key, r]));
    expect(byKey.rsvp).toEqual({ key: 'rsvp', amount: 5, dailyCap: null });
    expect(byKey.attend).toEqual({ key: 'attend', amount: 30, dailyCap: null });
    expect(byKey.match_confirmed).toEqual({
      key: 'match_confirmed',
      amount: 20,
      dailyCap: 5,
    });
    expect(byKey.confirm_other).toEqual({ key: 'confirm_other', amount: 10, dailyCap: 5 });
    expect(byKey.win).toEqual({ key: 'win', amount: 10, dailyCap: null });
    expect(byKey.personal_best).toEqual({ key: 'personal_best', amount: 50, dailyCap: null });
    expect(byKey.streak4).toEqual({ key: 'streak4', amount: 100, dailyCap: null });
  });

  it('TC-CORE-XP-01: 같은 일정 참석 응답 중복이면 rsvp XP는 1번만(+5)', () => {
    const first = applyXpAward({
      currentXp: 0,
      currentLevel: 1,
      ruleAmount: 5,
      dailyAwardedCount: 0,
      dailyCap: null,
      alreadyAwardedForRef: false,
      thresholds,
    });
    expect(first.awarded).toBe(5);
    expect(first.xp).toBe(5);

    const second = applyXpAward({
      currentXp: first.xp,
      currentLevel: first.level,
      ruleAmount: 5,
      dailyAwardedCount: 0,
      dailyCap: null,
      alreadyAwardedForRef: true,
      thresholds,
    });
    expect(second.awarded).toBe(0);
    expect(second.skippedReason).toBe('duplicate');
    expect(second.xp).toBe(5);
  });

  it('TC-CORE-XP-02: 하루 경기 확정 6건이면 5건까지만(+20×5)', () => {
    let xp = 0;
    let level = 1;
    let awardedTotal = 0;
    for (let i = 0; i < 6; i += 1) {
      const r = applyXpAward({
        currentXp: xp,
        currentLevel: level,
        ruleAmount: 20,
        dailyAwardedCount: i,
        dailyCap: 5,
        alreadyAwardedForRef: false,
        thresholds,
      });
      awardedTotal += r.awarded;
      xp = r.xp;
      level = r.level;
    }
    expect(awardedTotal).toBe(100);
    expect(xp).toBe(100);
  });

  it('TC-CORE-XP-03: 확인해주기 6회면 5회까지만', () => {
    let count = 0;
    for (let i = 0; i < 6; i += 1) {
      const r = applyXpAward({
        currentXp: 0,
        currentLevel: 1,
        ruleAmount: 10,
        dailyAwardedCount: i,
        dailyCap: 5,
        alreadyAwardedForRef: false,
        thresholds,
      });
      if (r.awarded > 0) count += 1;
    }
    expect(count).toBe(5);
  });

  it('TC-CORE-XP-04: 레벨 경계 직전 + XP → 레벨업 1회, 여러 레벨 동시 상승 시 최종 레벨', () => {
    const custom = [
      { level: 1, xpRequired: 0 },
      { level: 2, xpRequired: 100 },
      { level: 3, xpRequired: 200 },
      { level: 4, xpRequired: 300 },
    ];
    const near = applyXpAward({
      currentXp: 95,
      currentLevel: 1,
      ruleAmount: 10,
      dailyAwardedCount: 0,
      dailyCap: null,
      alreadyAwardedForRef: false,
      thresholds: custom,
    });
    expect(near.leveledUp).toBe(true);
    expect(near.oldLevel).toBe(1);
    expect(near.level).toBe(2);

    const jump = applyXpAward({
      currentXp: 50,
      currentLevel: 1,
      ruleAmount: 260,
      dailyAwardedCount: 0,
      dailyCap: null,
      alreadyAwardedForRef: false,
      thresholds: custom,
    });
    expect(jump.leveledUp).toBe(true);
    expect(jump.level).toBe(4);
    expect(jump.oldLevel).toBe(1);
  });

  it('TC-CORE-XP-05: 4주 연속 출석이면 지급, 결석 주가 끼면 안 함', () => {
    expect(hasFourWeekAttendanceStreak([true, true, true, true])).toBe(true);
    expect(hasFourWeekAttendanceStreak([true, true, false, true])).toBe(false);
    expect(hasFourWeekAttendanceStreak([true, true, true])).toBe(false);
    expect(hasFourWeekAttendanceStreak([false, true, true, true, true])).toBe(true);
  });

  it('레벨 임계값 곡선: L1=0, 단조 증가, L50까지', () => {
    expect(xpRequiredForLevel(1)).toBe(0);
    expect(xpRequiredForLevel(2)).toBe(80);
    const rows = buildLevelThresholds();
    expect(rows).toHaveLength(50);
    for (let i = 1; i < rows.length; i += 1) {
      expect(rows[i]!.xpRequired).toBeGreaterThan(rows[i - 1]!.xpRequired);
    }
    expect(levelFromXp(0)).toBe(1);
    expect(levelFromXp(80)).toBe(2);
    expect(levelFromXp(xpRequiredForLevel(50))).toBe(50);
  });
});

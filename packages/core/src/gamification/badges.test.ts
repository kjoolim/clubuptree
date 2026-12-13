import { describe, expect, it } from 'vitest';

import {
  DEFAULT_BADGES,
  evaluateBadges,
  isGolfLifeBest,
  validateFeaturedBadgeIds,
  winStreakReached,
  type BadgeCode,
  type BadgeEvalInput,
} from './badges.js';
import { DEFAULT_TITLES, isTitleUnlocked } from './titles.js';

function base(partial: Partial<BadgeEvalInput> = {}): BadgeEvalInput {
  return {
    owned: [],
    confirmedMatchCount: 0,
    attendanceCount: 0,
    weeksWithAttendance: [],
    golfGross: null,
    previousBestGross: null,
    currentWinStreak: 0,
    ...partial,
  };
}

describe('TC-CORE-BDG 배지 판정 (08 §3.4)', () => {
  it('시드 5종이 PRD·04 코드와 같다', () => {
    expect(DEFAULT_BADGES.map((b) => b.code)).toEqual([
      'first_match',
      'attend_10',
      'streak_4w',
      'life_best',
      'win_10_row',
    ]);
  });

  it('TC-CORE-BDG-01: 첫 경기 확정 → first_match 1회만', () => {
    const first = evaluateBadges(base({ confirmedMatchCount: 1 }));
    const fm = first.find((r) => r.code === 'first_match');
    expect(fm).toEqual({
      code: 'first_match',
      award: true,
      emitFeed: true,
      feedKind: 'badge',
    });

    const again = evaluateBadges(
      base({ confirmedMatchCount: 5, owned: ['first_match'] }),
    );
    expect(again.find((r) => r.code === 'first_match')).toBeUndefined();
  });

  it('TC-CORE-BDG-02: 골프 라이프 베스트 갱신 → life_best + 피드, 동점은 아님', () => {
    expect(isGolfLifeBest(78, 80)).toBe(true);
    expect(isGolfLifeBest(80, 80)).toBe(false);
    expect(isGolfLifeBest(82, 80)).toBe(false);
    expect(isGolfLifeBest(78, null)).toBe(true);

    const renew = evaluateBadges(
      base({ golfGross: 78, previousBestGross: 80 }),
    );
    expect(renew.find((r) => r.code === 'life_best')).toEqual({
      code: 'life_best',
      award: true,
      emitFeed: true,
      feedKind: 'life_best',
    });

    const ownedRenew = evaluateBadges(
      base({
        owned: ['life_best'],
        golfGross: 76,
        previousBestGross: 78,
      }),
    );
    expect(ownedRenew.find((r) => r.code === 'life_best')).toEqual({
      code: 'life_best',
      award: false,
      emitFeed: true,
      feedKind: 'life_best',
    });

    const tie = evaluateBadges(
      base({ golfGross: 78, previousBestGross: 78 }),
    );
    expect(tie.find((r) => r.code === 'life_best')).toBeUndefined();
  });

  it('TC-CORE-BDG-03: 10연승 후 패배 후 다시 10연승 → 배지 1회, 피드 2회', () => {
    expect(winStreakReached(10, 10)).toBe(true);
    expect(winStreakReached(11, 10)).toBe(false);
    expect(winStreakReached(9, 10)).toBe(false);

    const first10 = evaluateBadges(base({ currentWinStreak: 10 }));
    expect(first10.find((r) => r.code === 'win_10_row')).toEqual({
      code: 'win_10_row',
      award: true,
      emitFeed: true,
      feedKind: 'win_streak',
    });

    // 패배 후 재연승 중 (아직 10 미만)
    const mid = evaluateBadges(
      base({ owned: ['win_10_row'] as BadgeCode[], currentWinStreak: 7 }),
    );
    expect(mid.find((r) => r.code === 'win_10_row')).toBeUndefined();

    // 다시 10 도달: 배지 없음, 피드만
    const second10 = evaluateBadges(
      base({ owned: ['win_10_row'] as BadgeCode[], currentWinStreak: 10 }),
    );
    expect(second10.find((r) => r.code === 'win_10_row')).toEqual({
      code: 'win_10_row',
      award: false,
      emitFeed: true,
      feedKind: 'win_streak',
    });
  });

  it('출석 10회·4주 연속 조건을 판정한다', () => {
    const attend = evaluateBadges(base({ attendanceCount: 10 }));
    expect(attend.find((r) => r.code === 'attend_10')?.award).toBe(true);

    const streak = evaluateBadges(
      base({ weeksWithAttendance: [true, true, true, true] }),
    );
    expect(streak.find((r) => r.code === 'streak_4w')?.award).toBe(true);

    const broken = evaluateBadges(
      base({ weeksWithAttendance: [true, true, false, true] }),
    );
    expect(broken.find((r) => r.code === 'streak_4w')).toBeUndefined();
  });

  it('대표 배지는 최대 3개·보유분만', () => {
    expect(
      validateFeaturedBadgeIds(['a', 'b', 'c'], ['a', 'b', 'c', 'd']),
    ).toEqual({ ok: true });
    expect(validateFeaturedBadgeIds(['a', 'b', 'c', 'd'], ['a', 'b', 'c', 'd'])).toEqual({
      ok: false,
      reason: 'too_many',
    });
    expect(validateFeaturedBadgeIds(['a', 'a'], ['a'])).toEqual({
      ok: false,
      reason: 'duplicate',
    });
    expect(validateFeaturedBadgeIds(['x'], ['a'])).toEqual({
      ok: false,
      reason: 'not_owned',
    });
  });
});

describe('칭호 해금 (FR-C03)', () => {
  it('레벨·배지 조건으로 해금한다', () => {
    expect(DEFAULT_TITLES).toHaveLength(3);
    expect(
      isTitleUnlocked({ level: 10 }, { level: 9, ownedBadgeCodes: [] }),
    ).toBe(false);
    expect(
      isTitleUnlocked({ level: 10 }, { level: 10, ownedBadgeCodes: [] }),
    ).toBe(true);
    expect(
      isTitleUnlocked(
        { badge: 'attend_10' },
        { level: 1, ownedBadgeCodes: ['attend_10'] },
      ),
    ).toBe(true);
    expect(
      isTitleUnlocked(
        { badge: 'win_10_row' },
        { level: 20, ownedBadgeCodes: [] },
      ),
    ).toBe(false);
  });
});

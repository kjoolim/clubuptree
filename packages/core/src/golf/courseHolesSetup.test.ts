import { describe, expect, it } from 'vitest';

import {
  canSaveCourseHolesSetup,
  courseHoleSourceKey,
  defaultHolePars,
  holeParsSum,
  normalizeHoleHandicaps,
  validateHoleHandicaps,
} from './courseHolesSetup.js';

describe('courseHolesSetup (CLU-203)', () => {
  it('기본 파·합·출처 키', () => {
    expect(defaultHolePars(9)).toEqual([4, 4, 4, 4, 4, 4, 4, 4, 4]);
    expect(holeParsSum([3, 4, 5, 4, 3, 4, 5, 4, 4])).toBe(36);
    expect(courseHoleSourceKey('club_override')).toBe('club_override');
    expect(courseHoleSourceKey('master_verified')).toBe('master_verified');
    expect(courseHoleSourceKey('master_unverified')).toBe('master_unverified');
    expect(courseHoleSourceKey(null)).toBe('master_unverified');
  });

  it('파 3~6·합이 맞으면 저장 가능하고 파6도 허용한다', () => {
    const pars = [3, 4, 5, 6, 3, 4, 5, 4, 4];
    expect(canSaveCourseHolesSetup(pars, 9)).toBe(true);
    expect(canSaveCourseHolesSetup([2, 4, 4, 4, 4, 4, 4, 4, 4], 9)).toBe(false);
    expect(canSaveCourseHolesSetup([4, 4, 4], 9)).toBe(false);
  });

  it('핸디는 null이거나 1~18·길이 일치여야 한다', () => {
    expect(validateHoleHandicaps(null, 9)).toEqual({ ok: true });
    expect(validateHoleHandicaps([1, 2, 3, 4, 5, 6, 7, 8, 9], 9)).toEqual({ ok: true });
    expect(validateHoleHandicaps([1, 2], 9)).toEqual({ ok: false, reason: 'length' });
    expect(validateHoleHandicaps([1, 2, 3, 4, 5, 6, 7, 8, 19], 9)).toEqual({
      ok: false,
      reason: 'value',
    });
    expect(
      canSaveCourseHolesSetup(defaultHolePars(9), 9, [1, 2, 3, 4, 5, 6, 7, 8, 9]),
    ).toBe(true);
    expect(canSaveCourseHolesSetup(defaultHolePars(9), 9, [0, 2, 3, 4, 5, 6, 7, 8, 9])).toBe(
      false,
    );
  });

  it('핸디 전부 비우면 null로 정규화한다', () => {
    expect(normalizeHoleHandicaps([null, null, null, null, null, null, null, null, null], 9)).toBeNull();
    expect(normalizeHoleHandicaps([1, 2, 3, 4, 5, 6, 7, 8, 9], 9)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9,
    ]);
    expect(normalizeHoleHandicaps([1, null, 3, 4, 5, 6, 7, 8, 9], 9)).toBeNull();
  });
});

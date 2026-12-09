import { describe, expect, it } from 'vitest';

import {
  computeAge,
  computeMemberHandicap,
  standardTestPolicy,
  type HandicapPolicy,
} from './policy.js';

const BASE_HANDICAP = 18.4;

const stdRules: HandicapPolicy['rules'] = [
  { id: 'r60', label: '60세 이상', when: { age_gte: 60 }, adjust: { op: 'add', value: 2 } },
  { id: 'r70', label: '70세 이상', when: { age_gte: 70 }, adjust: { op: 'add', value: 4 } },
];

function member(age: number, extra: Record<string, unknown> = {}) {
  const birthYear = 2025 - age;
  return {
    clubHandicapScreen: BASE_HANDICAP,
    birthYear,
    birthMonth: 6,
    birthDay: 15,
    gender: 'male' as const,
    tags: [] as string[],
    ...extra,
  };
}

describe('TC-CORE-HP 핸디 정책 (08 §3.6-1)', () => {
  it('TC-CORE-HP-01: 만 55세 → 규칙 미적용', () => {
    const policy = standardTestPolicy({ rules: [stdRules[0]!], combine: 'sum' });
    const r = computeMemberHandicap(policy, member(55), { referenceDate: '2025-06-01' });
    expect(r.finalValue).toBe(18);
    expect(r.applied).toHaveLength(0);
  });

  it('TC-CORE-HP-02: 만 63세, best_one 기본 → 20', () => {
    const policy = standardTestPolicy({ rules: stdRules });
    const r = computeMemberHandicap(policy, member(63), { referenceDate: '2025-06-01' });
    expect(r.finalValue).toBe(20);
  });

  it('TC-CORE-HP-03: 만 72세, sum → 24', () => {
    const policy = standardTestPolicy({ rules: stdRules, combine: 'sum' });
    const r = computeMemberHandicap(policy, member(72), { referenceDate: '2025-06-01' });
    expect(r.finalValue).toBe(24);
  });

  it('TC-CORE-HP-04: 만 72세, best_one → 22', () => {
    const policy = standardTestPolicy({ rules: stdRules });
    const r = computeMemberHandicap(policy, member(72), { referenceDate: '2025-06-01' });
    expect(r.finalValue).toBe(22);
  });

  it('TC-CORE-HP-05: 여성 63세, sum → 25', () => {
    const policy = standardTestPolicy({
      rules: [
        stdRules[0]!,
        { id: 'rf', label: '여성', when: { gender: 'female' }, adjust: { op: 'add', value: 5 } },
      ],
      combine: 'sum',
    });
    const r = computeMemberHandicap(policy, member(63, { gender: 'female' }), {
      referenceDate: '2025-06-01',
    });
    expect(r.finalValue).toBe(25);
  });

  it("TC-CORE-HP-06: 태그 신입 고정 20 + 60세 가산 → 22", () => {
    const policy = standardTestPolicy({
      rules: [
        { id: 'new', label: '신입', when: { tag: '신입' }, adjust: { op: 'set', value: 20 } },
        stdRules[0]!,
      ],
      combine: 'sum',
    });
    const r = computeMemberHandicap(policy, member(63, { tags: ['신입'] }), {
      referenceDate: '2025-06-01',
    });
    expect(r.finalValue).toBe(22);
  });

  it('TC-CORE-HP-07: 상한 36', () => {
    const policy = standardTestPolicy({
      rules: [{ id: 'rf', label: '여성', when: { gender: 'female' }, adjust: { op: 'add', value: 5 } }],
      combine: 'sum',
    });
    const r = computeMemberHandicap(
      policy,
      { clubHandicapScreen: 34, gender: 'female', tags: [] },
      { referenceDate: '2025-06-01' },
    );
    expect(r.finalValue).toBe(36);
  });

  it('TC-CORE-HP-08: 출생연도 없음 → 경고', () => {
    const policy = standardTestPolicy({ rules: stdRules, combine: 'sum' });
    const r = computeMemberHandicap(
      policy,
      { clubHandicapScreen: BASE_HANDICAP, tags: [] },
      { referenceDate: '2025-06-01' },
    );
    expect(r.finalValue).toBe(18);
    expect(r.warnings).toContain('나이 정보 없음');
    expect(r.applied).toHaveLength(0);
  });

  it('TC-CORE-HP-09: age_basis event_date vs year_end', () => {
    const birthYear = 1963;
    const rules = [{ id: 'r60', label: '60세 이상', when: { age_gte: 62 }, adjust: { op: 'add' as const, value: 2 } }];
    const m = {
      clubHandicapScreen: BASE_HANDICAP,
      birthYear,
      birthMonth: 12,
      birthDay: 31,
      tags: [] as string[],
    };
    const yearEnd = computeMemberHandicap(
      standardTestPolicy({ rules, ageBasis: 'year_end' }),
      m,
      { referenceDate: '2025-06-01' },
    );
    const eventDate = computeMemberHandicap(
      standardTestPolicy({ rules, ageBasis: 'event_date' }),
      m,
      { referenceDate: '2025-06-01' },
    );
    expect(computeAge(m, 'year_end', { referenceDate: '2025-06-01' })).toBe(62);
    expect(computeAge(m, 'event_date', { referenceDate: '2025-06-01' })).toBe(61);
    expect(yearEnd.finalValue).toBe(20);
    expect(eventDate.finalValue).toBe(18);
  });
});
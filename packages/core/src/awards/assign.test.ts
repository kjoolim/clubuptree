import { describe, expect, it } from 'vitest';

import {
  assignAwards,
  standardTestAwardTypes,
  STANDARD_GROSS_STANDINGS,
  STANDARD_NET_STANDINGS,
  type AwardTypeInput,
} from './assign.js';

const EVENT = '2025-06-15';

function baseInput(overrides: Partial<Parameters<typeof assignAwards>[0]> = {}) {
  return {
    event_date: EVENT,
    award_types: standardTestAwardTypes(),
    gross_standings: STANDARD_GROSS_STANDINGS,
    net_standings: STANDARD_NET_STANDINGS,
    history: [],
    ...overrides,
  };
}

function byId(assignments: ReturnType<typeof assignAwards>['assignments'], id: string) {
  return assignments.find((a) => a.award_type_id === id);
}

describe('TC-CORE-AW 시상 배정 (08 §3.6-2)', () => {
  it('TC-CORE-AW-01: 중복 방지 없음', () => {
    const { assignments } = assignAwards(baseInput());
    expect(byId(assignments, 'medalist')?.user_id).toBe('A');
    expect(byId(assignments, 'net1')?.user_id).toBe('A');
    expect(byId(assignments, 'net2')?.user_id).toBe('B');
    expect(byId(assignments, 'net3')?.user_id).toBe('C');
  });

  it('TC-CORE-AW-02: 대회 내 1인 1개', () => {
    const { assignments } = assignAwards(
      baseInput({ award_types: standardTestAwardTypes({ max_per_event: 1 }) }),
    );
    expect(byId(assignments, 'medalist')?.user_id).toBe('A');
    expect(byId(assignments, 'net1')?.user_id).toBe('B');
    expect(byId(assignments, 'net2')?.user_id).toBe('C');
    expect(byId(assignments, 'net3')?.user_id).toBe('D');
    const net1Skips = byId(assignments, 'net1')?.skipped ?? [];
    expect(net1Skips.some((s) => s.user_id === 'A' && s.reason === 'max_per_event')).toBe(true);
  });

  it('TC-CORE-AW-03: 네트1 6개월 재수상 금지 + 대회 내 1개', () => {
    const types = standardTestAwardTypes({ max_per_event: 1 }).map((t) =>
      t.id === 'net1'
        ? {
            ...t,
            dedupe: {
              max_per_event: 1,
              same_award_cooldown: { unit: 'months' as const, value: 6 },
            },
          }
        : t,
    );
    const { assignments } = assignAwards(
      baseInput({
        award_types: types,
        history: [{ user_id: 'B', award_type_id: 'net1', granted_at: '2025-03-01' }],
      }),
    );
    expect(byId(assignments, 'medalist')?.user_id).toBe('A');
    expect(byId(assignments, 'net1')?.user_id).toBe('C');
    expect(byId(assignments, 'net2')?.user_id).toBe('B');
    expect(byId(assignments, 'net3')?.user_id).toBe('D');
    expect(
      byId(assignments, 'net1')?.skipped.some(
        (s) => s.user_id === 'B' && s.reason === 'same_award_cooldown',
      ),
    ).toBe(true);
  });

  it("TC-CORE-AW-04: 묶음 '순위상' 대회 내 1개", () => {
    const { assignments } = assignAwards(
      baseInput({
        award_types: standardTestAwardTypes({ group_once_per_event: true }),
      }),
    );
    const netUsers = ['net1', 'net2', 'net3'].map((id) => byId(assignments, id)?.user_id);
    expect(new Set(netUsers).size).toBe(3);
  });

  it('TC-CORE-AW-05: 연 2회 상한', () => {
    const { assignments } = assignAwards(
      baseInput({
        award_types: standardTestAwardTypes({ max_per_year: 2 }),
        history: [
          { user_id: 'A', award_type_id: 'net2', granted_at: '2025-01-10' },
          { user_id: 'A', award_type_id: 'net3', granted_at: '2025-02-10' },
        ],
      }),
    );
    expect(byId(assignments, 'medalist')?.skipped.some((s) => s.user_id === 'A')).toBe(true);
    expect(byId(assignments, 'medalist')?.user_id).not.toBe('A');
    expect(byId(assignments, 'net1')?.user_id).toBe('B');
  });

  it('TC-CORE-AW-06: 후보 부족(참가 3명, 상 4개)', () => {
    const types: AwardTypeInput[] = [
      ...standardTestAwardTypes(),
      {
        id: 'net4',
        name: '네트 4위',
        method: 'rank',
        criteria: { metric: 'net', rank: 4 },
        priority: 23,
      },
    ];
    const { assignments } = assignAwards(
      baseInput({
        award_types: types,
        net_standings: STANDARD_NET_STANDINGS.slice(0, 3),
      }),
    );
    expect(byId(assignments, 'net4')?.user_id).toBeNull();
    expect(byId(assignments, 'net4')?.basis.empty).toBe(true);
  });

  it('TC-CORE-AW-07: 수동 상 중복 경고·유지', () => {
    const types: AwardTypeInput[] = [
      ...standardTestAwardTypes({ max_per_event: 1 }),
      {
        id: 'longest',
        name: '롱기스트',
        method: 'manual',
        criteria: {},
        priority: 30,
        dedupe: { max_per_event: 1 },
      },
    ];
    const { assignments } = assignAwards(
      baseInput({
        award_types: types,
        manual: [{ award_type_id: 'longest', user_id: 'A' }],
      }),
    );
    const row = byId(assignments, 'longest');
    expect(row?.user_id).toBe('A');
    expect(row?.warnings.length).toBeGreaterThan(0);
    expect(row?.skipped.some((s) => s.user_id === 'A')).toBe(true);
  });

  it('TC-CORE-AW-08: 같은 입력 2회 동일', () => {
    const input = baseInput({ award_types: standardTestAwardTypes({ max_per_event: 1 }) });
    const a = assignAwards(input);
    const b = assignAwards(input);
    expect(a).toEqual(b);
  });
});
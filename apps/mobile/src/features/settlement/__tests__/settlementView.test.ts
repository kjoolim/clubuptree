import { splitSettlement } from '@clubuptree/core';

import { applySplitResult, redistribute, type LocalLine } from '../settlementView';

const A = 'a0000000-0000-4000-8000-000000000001';
const B = 'a0000000-0000-4000-8000-000000000002';
const C = 'a0000000-0000-4000-8000-000000000003';

function line(over: Partial<LocalLine> & { userId: string; name: string }): LocalLine {
  return {
    isPlaceholder: false,
    included: true,
    fixed: false,
    amount: 0,
    tier: 'member',
    guestCount: 0,
    ...over,
  };
}

describe('settlementView · core 재배분 (CLU-186 PR3)', () => {
  it('고정·제외 후 equal 결과가 core와 같다', () => {
    const lines = [
      line({ userId: A, name: 'A', amount: 10000, fixed: true }),
      line({ userId: B, name: 'B', included: false }),
      line({ userId: C, name: 'C' }),
    ];
    const expected = splitSettlement({
      totalAmount: 30000,
      splitType: 'equal',
      lines: lines.map((l) => ({
        userId: l.userId,
        included: l.included,
        fixed: l.fixed,
        amount: l.amount,
      })),
    });
    const preview = redistribute(lines, 30000, 'equal');
    expect(preview).toEqual(expected);
    expect(preview.lines.find((l) => l.userId === A)?.amount).toBe(10000);
    expect(preview.lines.find((l) => l.userId === B)?.amount).toBe(0);
    expect(preview.lines.find((l) => l.userId === C)?.amount).toBe(20000);
  });

  it('끝전 반올림·총무 부담이 core와 같다', () => {
    const lines = [
      line({ userId: A, name: 'A' }),
      line({ userId: B, name: 'B' }),
      line({ userId: C, name: 'C' }),
    ];
    const expected = splitSettlement({
      totalAmount: 1000,
      splitType: 'equal',
      lines: lines.map((l) => ({
        userId: l.userId,
        included: l.included,
        fixed: l.fixed,
        amount: l.amount,
      })),
      remainderRound: '100',
      remainderBearer: 'treasurer',
      remainderBearerUserId: A,
    });
    const preview = redistribute(lines, 1000, 'equal', {
      remainderRound: '100',
      remainderBearer: 'treasurer',
      remainderBearerUserId: A,
    });
    expect(preview).toEqual(expected);
  });

  it('applySplitResult가 이름을 유지한다', () => {
    const lines = [line({ userId: A, name: '김운영' })];
    const result = redistribute(lines, 5000, 'equal');
    const next = applySplitResult(lines, result);
    expect(next[0]?.name).toBe('김운영');
    expect(next[0]?.amount).toBe(5000);
  });
});

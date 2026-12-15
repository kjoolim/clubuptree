import { describe, expect, it } from 'vitest';

import { computeLateCancelFee } from './lateCancel.js';

describe('computeLateCancelFee', () => {
  it('전액 부담', () => {
    expect(computeLateCancelFee({ baseAmount: 50000, policy: 'full_charge' })).toBe(50000);
  });

  it('비율 부담', () => {
    expect(
      computeLateCancelFee({ baseAmount: 50000, policy: 'percent_charge', percent: 50 }),
    ).toBe(25000);
  });

  it('대체 성공이면 0', () => {
    expect(
      computeLateCancelFee({
        baseAmount: 50000,
        policy: 'substitute_first',
        substituted: true,
      }),
    ).toBe(0);
  });

  it('대체 실패·미대표면 전액', () => {
    expect(
      computeLateCancelFee({
        baseAmount: 50000,
        policy: 'substitute_first',
        substituted: false,
      }),
    ).toBe(50000);
  });
});

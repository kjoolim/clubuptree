import { describe, expect, it } from 'vitest';

import { computeFlatCashLedger } from './flatCash.js';

describe('computeFlatCashLedger', () => {
  it('정액 합이 실비보다 크면 회비 수입', () => {
    expect(computeFlatCashLedger({ flatPerPerson: 20000, attendees: 5, actualTotal: 90000 })).toEqual(
      {
        collected: 100000,
        difference: 10000,
        duesExpense: 0,
        surplusIncome: 10000,
      },
    );
  });

  it('실비가 더 크면 회비 지출', () => {
    expect(computeFlatCashLedger({ flatPerPerson: 20000, attendees: 5, actualTotal: 110000 })).toEqual(
      {
        collected: 100000,
        difference: -10000,
        duesExpense: 10000,
        surplusIncome: 0,
      },
    );
  });
});

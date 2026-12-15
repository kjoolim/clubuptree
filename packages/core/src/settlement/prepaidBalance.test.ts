import { describe, expect, it } from 'vitest';

import { computePrepaidMemberBalance } from './prepaidBalance.js';

describe('computePrepaidMemberBalance', () => {
  it('잉여를 환급한다', () => {
    expect(
      computePrepaidMemberBalance({
        prepaidPaid: 50000,
        actualShare: 40000,
        policy: 'refund',
      }),
    ).toEqual({ difference: 10000, toDues: 0, refund: 10000, extraCharge: 0 });
  });

  it('잉여를 회비 적립한다', () => {
    expect(
      computePrepaidMemberBalance({
        prepaidPaid: 50000,
        actualShare: 40000,
        policy: 'to_dues',
      }),
    ).toEqual({ difference: 10000, toDues: 10000, refund: 0, extraCharge: 0 });
  });

  it('부족분을 추가 청구한다', () => {
    expect(
      computePrepaidMemberBalance({
        prepaidPaid: 30000,
        actualShare: 45000,
        policy: 'extra_charge',
      }),
    ).toEqual({ difference: -15000, toDues: 0, refund: 0, extraCharge: 15000 });
  });

  it('to_dues면 부족분도 회원 청구 없음', () => {
    expect(
      computePrepaidMemberBalance({
        prepaidPaid: 30000,
        actualShare: 45000,
        policy: 'to_dues',
      }),
    ).toEqual({ difference: -15000, toDues: 0, refund: 0, extraCharge: 0 });
  });
});

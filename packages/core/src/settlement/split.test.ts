import { describe, expect, it } from 'vitest';

import {
  settlementNeedsBalanceWarning,
  splitSettlement,
} from './split.js';

describe('splitSettlement equal', () => {
  it('N분의1로 나눈다', () => {
    const r = splitSettlement({
      totalAmount: 30000,
      splitType: 'equal',
      lines: [
        { userId: 'a', included: true, fixed: false, amount: 0 },
        { userId: 'b', included: true, fixed: false, amount: 0 },
        { userId: 'c', included: true, fixed: false, amount: 0 },
      ],
    });
    expect(r.lines.map((l) => l.amount)).toEqual([10000, 10000, 10000]);
    expect(r.difference).toBe(0);
  });

  it('나누어떨어지지 않으면 앞에서부터 1원씩', () => {
    const r = splitSettlement({
      totalAmount: 100,
      splitType: 'equal',
      lines: [
        { userId: 'a', included: true, fixed: false, amount: 0 },
        { userId: 'b', included: true, fixed: false, amount: 0 },
        { userId: 'c', included: true, fixed: false, amount: 0 },
      ],
    });
    expect(r.lines.map((l) => l.amount)).toEqual([34, 33, 33]);
    expect(r.allocatedSum).toBe(100);
  });

  it('제외한 사람은 0원', () => {
    const r = splitSettlement({
      totalAmount: 20000,
      splitType: 'equal',
      lines: [
        { userId: 'a', included: true, fixed: false, amount: 0 },
        { userId: 'b', included: false, fixed: false, amount: 999 },
        { userId: 'c', included: true, fixed: false, amount: 0 },
      ],
    });
    expect(r.lines.find((l) => l.userId === 'b')?.amount).toBe(0);
    expect(r.lines.filter((l) => l.included).map((l) => l.amount)).toEqual([10000, 10000]);
  });

  it('고정(🔒)은 유지하고 나머지를 미고정끼리 나눈다', () => {
    const r = splitSettlement({
      totalAmount: 30000,
      splitType: 'equal',
      lines: [
        { userId: 'a', included: true, fixed: true, amount: 5000 },
        { userId: 'b', included: true, fixed: false, amount: 0 },
        { userId: 'c', included: true, fixed: false, amount: 0 },
      ],
    });
    expect(r.lines.find((l) => l.userId === 'a')?.amount).toBe(5000);
    expect(r.lines.find((l) => l.userId === 'b')?.amount).toBe(12500);
    expect(r.lines.find((l) => l.userId === 'c')?.amount).toBe(12500);
    expect(r.difference).toBe(0);
  });
});

describe('splitSettlement tiered', () => {
  it('회원·게스트·면제 요금을 적용한다', () => {
    const r = splitSettlement({
      totalAmount: 0,
      splitType: 'tiered',
      tierFees: { member: 10000, guest: 15000, exempt: 0 },
      lines: [
        { userId: 'a', included: true, fixed: false, amount: 0, tier: 'member', guestCount: 1 },
        { userId: 'b', included: true, fixed: false, amount: 0, tier: 'guest' },
        { userId: 'c', included: true, fixed: false, amount: 0, tier: 'exempt' },
      ],
    });
    expect(r.lines.find((l) => l.userId === 'a')?.amount).toBe(25000);
    expect(r.lines.find((l) => l.userId === 'b')?.amount).toBe(15000);
    expect(r.lines.find((l) => l.userId === 'c')?.amount).toBe(0);
  });
});

describe('splitSettlement remainder', () => {
  it('백원 반올림 후 끝전을 총무에게 더한다', () => {
    const r = splitSettlement({
      totalAmount: 30150,
      splitType: 'equal',
      remainderRound: '100',
      remainderBearer: 'treasurer',
      remainderBearerUserId: 'a',
      lines: [
        { userId: 'a', included: true, fixed: false, amount: 0 },
        { userId: 'b', included: true, fixed: false, amount: 0 },
        { userId: 'c', included: true, fixed: false, amount: 0 },
      ],
    });
    // 10050 each → round 10100/10000/10100? 30150/3 = 10050 → round to 10100,10000,10100 = 30200
    // remainder = 30150-30200 = -50 → treasurer a gets -50
    expect(r.allocatedSum).toBe(30150);
    expect(settlementNeedsBalanceWarning(r)).toBe(false);
  });

  it('회비 부담이면 차액을 remainder로 남긴다', () => {
    const r = splitSettlement({
      totalAmount: 30150,
      splitType: 'equal',
      remainderRound: '100',
      remainderBearer: 'club_dues',
      lines: [
        { userId: 'a', included: true, fixed: false, amount: 0 },
        { userId: 'b', included: true, fixed: false, amount: 0 },
        { userId: 'c', included: true, fixed: false, amount: 0 },
      ],
    });
    expect(r.difference).not.toBe(0);
    expect(settlementNeedsBalanceWarning(r)).toBe(true);
  });
});

describe('splitSettlement manual', () => {
  it('직접 금액을 그대로 쓴다', () => {
    const r = splitSettlement({
      totalAmount: 10000,
      splitType: 'manual',
      lines: [
        { userId: 'a', included: true, fixed: true, amount: 7000 },
        { userId: 'b', included: true, fixed: true, amount: 3000 },
      ],
    });
    expect(r.allocatedSum).toBe(10000);
    expect(r.difference).toBe(0);
  });
});

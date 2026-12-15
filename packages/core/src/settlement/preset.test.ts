import { describe, expect, it } from 'vitest';

import { applySettlementPreset } from './preset.js';

describe('applySettlementPreset', () => {
  it('골프 월례회는 선입금·총무 일괄', () => {
    const d = applySettlementPreset('golf_monthly', { prepaidAmount: 80000 });
    expect(d.enablePrepaid).toBe(true);
    expect(d.payerType).toBe('treasurer');
    expect(d.prepaidAmount).toBe(80000);
    expect(d.defaultMethod).toBe('transfer');
  });

  it('족구형 정액 현금', () => {
    const d = applySettlementPreset('flat_cash', { flatAmount: 20000 });
    expect(d.enablePrepaid).toBe(false);
    expect(d.defaultMethod).toBe('cash');
    expect(d.flatAmount).toBe(20000);
  });

  it('회비 일괄', () => {
    expect(applySettlementPreset('dues_all').payerType).toBe('club_dues');
  });

  it('각자 계산', () => {
    expect(applySettlementPreset('self_pay').payerType).toBe('self_pay');
  });

  it('defaultMethod 설정을 존중한다', () => {
    expect(
      applySettlementPreset('golf_monthly', { prepaidAmount: 1, defaultMethod: 'cash' }).defaultMethod,
    ).toBe('cash');
  });
});

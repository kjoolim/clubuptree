import { evaluateLateCancelGate, lateCancelSheetMessageKey } from '../lateCancelGate';

describe('lateCancelGate (CLU-186 PR2)', () => {
  const starts = '2030-06-10T01:00:00.000Z';
  const settings = {
    cancel_deadline_days: 3,
    late_cancel_policy: 'full_charge' as const,
    late_cancel_percent: null,
  };

  it('마감 전이면 시트가 필요 없다', () => {
    const now = Date.parse('2030-06-01T00:00:00.000Z');
    expect(
      evaluateLateCancelGate({ startsAt: starts, settings, baseAmount: 50000, nowMs: now }),
    ).toEqual({ needed: false });
  });

  it('마감 후면 full_charge 위약 전액', () => {
    const now = Date.parse('2030-06-09T00:00:00.000Z');
    const r = evaluateLateCancelGate({
      startsAt: starts,
      settings,
      baseAmount: 50000,
      nowMs: now,
    });
    expect(r.needed).toBe(true);
    if (r.needed) {
      expect(r.feeAmount).toBe(50000);
      expect(lateCancelSheetMessageKey(r.policy)).toBe('full');
    }
  });

  it('percent_charge는 비율 금액', () => {
    const now = Date.parse('2030-06-09T00:00:00.000Z');
    const r = evaluateLateCancelGate({
      startsAt: starts,
      settings: {
        cancel_deadline_days: 3,
        late_cancel_policy: 'percent_charge',
        late_cancel_percent: 50,
      },
      baseAmount: 50000,
      nowMs: now,
    });
    expect(r.needed && r.feeAmount).toBe(25000);
    if (r.needed) expect(lateCancelSheetMessageKey(r.policy)).toBe('percent');
  });

  it('substitute_first 메시지 키', () => {
    expect(lateCancelSheetMessageKey('substitute_first')).toBe('substitute');
  });
});

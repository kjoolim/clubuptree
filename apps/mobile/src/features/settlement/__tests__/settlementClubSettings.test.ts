import {
  lateCancelSettingsSummary,
  lateCancelUnresolvedPreviewKey,
  validateClubSettlementSettings,
} from '../settlementClubSettings';

describe('settlementClubSettings (CLU-186 PR3)', () => {
  it('골프형 세부값·마감·비율을 검증한다', () => {
    expect(
      validateClubSettlementSettings({
        settlement_preset: 'golf_monthly',
        settlement_preset_config: { prepaidAmount: 50000, prepaidBalancePolicy: 'to_dues' },
        cancel_deadline_days: 3,
        late_cancel_policy: 'percent_charge',
        late_cancel_percent: 50,
      }),
    ).toEqual({ ok: true });

    expect(
      validateClubSettlementSettings({
        settlement_preset: 'golf_monthly',
        settlement_preset_config: { prepaidAmount: -1 },
        cancel_deadline_days: 3,
        late_cancel_policy: 'full_charge',
        late_cancel_percent: null,
      }),
    ).toEqual({ ok: false, reason: 'prepaid' });

    expect(
      validateClubSettlementSettings({
        settlement_preset: 'flat_cash',
        settlement_preset_config: { flatAmount: 20000 },
        cancel_deadline_days: 31,
        late_cancel_policy: 'full_charge',
        late_cancel_percent: null,
      }),
    ).toEqual({ ok: false, reason: 'deadline' });

    expect(
      validateClubSettlementSettings({
        settlement_preset: 'split_transfer',
        settlement_preset_config: {},
        cancel_deadline_days: 2,
        late_cancel_policy: 'percent_charge',
        late_cancel_percent: null,
      }),
    ).toEqual({ ok: false, reason: 'percent' });
  });

  it('임박 취소 안내·미리보기 키를 만든다', () => {
    expect(
      lateCancelSettingsSummary({
        days: 3,
        policy: 'full_charge',
        percent: null,
      }),
    ).toEqual({
      key: 'club.settings.settlement.lateCancel.summary.full',
      params: { days: 3 },
    });
    expect(lateCancelUnresolvedPreviewKey('substitute_first')).toBe(
      'club.settings.settlement.lateCancel.preview.substitute_first',
    );
  });
});

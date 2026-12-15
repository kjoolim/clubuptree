import {
  claimPrepaidPayment,
  claimSettlementPayment,
  confirmCashPayments,
  confirmEventItemSettlement,
  confirmPrepaidPayment,
  confirmSettlementPayment,
  getEventPrepaidDetail,
  setPrepaidRefundStatus,
  unconfirmSettlementPayment,
  getEventItemSettlement,
  getClubSettlementSettings,
  updateClubSettlementSettings,
  applyEventSettlementPreset,
  saveSettlementLines,
  sendSettlementReminders,
  upsertEventItemSettlement,
} from '../api';

const mockRpc = jest.fn();
const mockMaybeSingle = jest.fn();
jest.mock('../../../lib/supabase/client', () => ({
  getSupabase: () => ({
    rpc: (...args: unknown[]) => mockRpc(...args),
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: (...args: unknown[]) => mockMaybeSingle(...args) }),
        in: () => ({ eq: () => ({ gt: async () => ({ data: [], error: null }) }) }),
      }),
    }),
  }),
}));

const ITEM = 'a1090000-0000-4000-8000-000000000001';
const USER = 'a1090000-0000-4000-8000-000000000002';

describe('settlement api (CLU-186 PR3·PR4)', () => {
  beforeEach(() => {
    mockRpc.mockReset();
    mockMaybeSingle.mockReset();
    mockMaybeSingle.mockResolvedValue({ data: null, error: null });
  });

  it('getEventItemSettlement는 zod로 검증한다', async () => {
    mockRpc.mockResolvedValue({
      data: {
        item_id: ITEM,
        settlement: null,
        lines: [],
        is_admin: true,
        is_collector: false,
      },
      error: null,
    });
    await expect(getEventItemSettlement(ITEM)).resolves.toMatchObject({
      item_id: ITEM,
      settlement: null,
      lines: [],
    });
  });

  it('upsert·save·confirm·수금 RPC를 호출한다', async () => {
    mockRpc.mockResolvedValue({ data: { ok: true }, error: null });
    await upsertEventItemSettlement(ITEM, {
      payer_type: 'treasurer',
      payer_user_id: USER,
      subsidy_type: 'none',
      split_type: 'equal',
      total_amount: 10000,
    });
    expect(mockRpc).toHaveBeenCalledWith(
      'upsert_event_item_settlement',
      expect.objectContaining({ p_item_id: ITEM }),
    );

    mockRpc.mockResolvedValue({
      data: { ok: true, allocated_sum: 10000, difference: 0 },
      error: null,
    });
    await expect(
      saveSettlementLines(ITEM, [
        { user_id: USER, included: true, amount: 10000, amount_fixed: false },
      ]),
    ).resolves.toEqual({ allocated_sum: 10000, difference: 0 });

    mockRpc.mockResolvedValue({ data: { ok: true }, error: null });
    await confirmEventItemSettlement(ITEM);
    expect(mockRpc).toHaveBeenCalledWith('confirm_event_item_settlement', { p_item_id: ITEM });

    mockRpc.mockResolvedValue({ data: { ok: true, transfer_status: 'claimed' }, error: null });
    await claimSettlementPayment(ITEM);
    expect(mockRpc).toHaveBeenCalledWith('claim_settlement_payment', { p_item_id: ITEM });

    mockRpc.mockResolvedValue({ data: { ok: true, placeholder_direct: false }, error: null });
    await expect(confirmSettlementPayment(ITEM, USER)).resolves.toEqual({
      placeholder_direct: false,
    });

    mockRpc.mockResolvedValue({ data: 2, error: null });
    await expect(sendSettlementReminders(ITEM)).resolves.toBe(2);

    mockRpc.mockResolvedValue({
      data: { ok: true, transfer_status: 'claimed' },
      error: null,
    });
    await expect(unconfirmSettlementPayment(ITEM, USER, '계좌 확인')).resolves.toEqual({
      transfer_status: 'claimed',
    });
    expect(mockRpc).toHaveBeenCalledWith('unconfirm_settlement_payment', {
      p_item_id: ITEM,
      p_user_id: USER,
      p_reason: '계좌 확인',
    });
  });

  it('선입금·현금 일괄 RPC를 호출한다 (CLU-186 PR2)', async () => {
    const EVENT = 'a1110000-0000-4000-8000-000000000001';
    mockRpc.mockResolvedValue({
      data: {
        event_id: EVENT,
        prepaid: {
          event_id: EVENT,
          amount_per_person: 50000,
          currency: 'KRW',
          included_kinds: ['round'],
          balance_policy: 'to_dues',
        },
        is_treasurer: true,
        is_admin: true,
        payments: [],
        my_payment: null,
        sums: { transfer_confirmed: 0, cash_confirmed: 0, pending: 0 },
      },
      error: null,
    });
    await expect(getEventPrepaidDetail(EVENT)).resolves.toMatchObject({
      event_id: EVENT,
      is_treasurer: true,
    });

    mockRpc.mockResolvedValue({ data: { ok: true }, error: null });
    await claimPrepaidPayment(EVENT);
    expect(mockRpc).toHaveBeenCalledWith('claim_prepaid_payment', { p_event_id: EVENT });

    mockRpc.mockResolvedValue({ data: { ok: true }, error: null });
    await confirmPrepaidPayment(EVENT, USER);
    expect(mockRpc).toHaveBeenCalledWith('confirm_prepaid_payment', {
      p_event_id: EVENT,
      p_user_id: USER,
    });

    mockRpc.mockResolvedValue({ data: { ok: true, count: 2 }, error: null });
    await expect(confirmCashPayments('prepaid', EVENT, [USER])).resolves.toBe(2);
    expect(mockRpc).toHaveBeenCalledWith('confirm_cash_payments', {
      p_scope: 'prepaid',
      p_target_id: EVENT,
      p_user_ids: [USER],
    });

    mockRpc.mockResolvedValue({
      data: { ok: true, refund_status: 'refunded', refund_amount: 40000, refund_method: 'transfer' },
      error: null,
    });
    await expect(
      setPrepaidRefundStatus(EVENT, USER, 'refunded', 40000, 'transfer'),
    ).resolves.toMatchObject({ refund_status: 'refunded' });
    expect(mockRpc).toHaveBeenCalledWith('set_prepaid_refund_status', {
      p_event_id: EVENT,
      p_user_id: USER,
      p_status: 'refunded',
      p_amount: 40000,
      p_method: 'transfer',
    });
  });

  it('클럽 정산 설정 읽기·저장·일정 프리셋 적용 (CLU-186 PR3)', async () => {
    const CLUB = 'a1110000-0000-4000-8000-000000000099';
    const EVENT_ID = 'a1110000-0000-4000-8000-000000000001';
    mockMaybeSingle.mockResolvedValue({
      data: {
        settlement_preset: 'golf_monthly',
        settlement_preset_config: { prepaidAmount: 50000 },
        cancel_deadline_days: 3,
        late_cancel_policy: 'substitute_first',
        late_cancel_percent: null,
      },
      error: null,
    });
    await expect(getClubSettlementSettings(CLUB)).resolves.toMatchObject({
      settlement_preset: 'golf_monthly',
      cancel_deadline_days: 3,
    });

    mockRpc.mockResolvedValue({
      data: {
        settlement_preset: 'flat_cash',
        settlement_preset_config: { flatAmount: 20000, defaultMethod: 'cash' },
        cancel_deadline_days: 2,
        late_cancel_policy: 'full_charge',
        late_cancel_percent: null,
      },
      error: null,
    });
    await expect(
      updateClubSettlementSettings(CLUB, {
        settlement_preset: 'flat_cash',
        settlement_preset_config: { flatAmount: 20000, defaultMethod: 'cash' },
        cancel_deadline_days: 2,
        late_cancel_policy: 'full_charge',
      }),
    ).resolves.toMatchObject({ settlement_preset: 'flat_cash' });
    expect(mockRpc).toHaveBeenCalledWith(
      'update_club_settings',
      expect.objectContaining({ p_club_id: CLUB }),
    );

    mockRpc.mockResolvedValue({ data: { ok: true }, error: null });
    await applyEventSettlementPreset(EVENT_ID);
    expect(mockRpc).toHaveBeenCalledWith('apply_event_settlement_preset', {
      p_event_id: EVENT_ID,
    });
  });
});

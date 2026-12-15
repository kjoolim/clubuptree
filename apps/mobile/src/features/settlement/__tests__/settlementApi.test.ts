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
  saveSettlementLines,
  sendSettlementReminders,
  upsertEventItemSettlement,
} from '../api';

const mockRpc = jest.fn();
jest.mock('../../../lib/supabase/client', () => ({
  getSupabase: () => ({
    rpc: (...args: unknown[]) => mockRpc(...args),
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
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
      p_kind: 'prepaid',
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
});

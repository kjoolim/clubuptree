import { submitRefundPrepaidViaOutbox } from '../submitRefundPrepaid';
import { OUTBOX_REFUND_PREPAID } from '../refundPrepaidPayload';

const mockSet = jest.fn();
jest.mock('../api', () => ({
  setPrepaidRefundStatus: (...args: unknown[]) => mockSet(...args),
}));

const EVENT = 'a1120000-0000-4000-8000-000000000001';
const USER = 'a1120000-0000-4000-8000-000000000002';

describe('submitRefundPrepaidViaOutbox (CLU-186 0112)', () => {
  beforeEach(() => {
    mockSet.mockReset();
  });

  it('온라인이면 RPC 후 outbox를 지운다', async () => {
    mockSet.mockResolvedValue({ refund_status: 'refunded' });
    const enqueue = jest.fn().mockResolvedValue(undefined);
    const remove = jest.fn().mockResolvedValue(undefined);
    await expect(
      submitRefundPrepaidViaOutbox({
        eventId: EVENT,
        userId: USER,
        amount: 40000,
        method: 'transfer',
        isOnline: true,
        enqueue,
        remove,
        key: 'c1120000-0000-4000-8000-000000000099',
      }),
    ).resolves.toEqual({ outcome: 'sent' });
    expect(enqueue).toHaveBeenCalledWith(
      expect.objectContaining({ type: OUTBOX_REFUND_PREPAID }),
    );
    expect(mockSet).toHaveBeenCalledWith(EVENT, USER, 'refunded', 40000, 'transfer');
    expect(remove).toHaveBeenCalled();
  });

  it('오프라인이면 queued만 한다', async () => {
    const enqueue = jest.fn().mockResolvedValue(undefined);
    const remove = jest.fn();
    await expect(
      submitRefundPrepaidViaOutbox({
        eventId: EVENT,
        userId: USER,
        amount: 40000,
        method: 'cash',
        isOnline: false,
        enqueue,
        remove,
      }),
    ).resolves.toEqual({ outcome: 'queued' });
    expect(mockSet).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });

  it('영구 오류면 rejected', async () => {
    const err = new Error('FORBIDDEN');
    err.name = 'FORBIDDEN';
    mockSet.mockRejectedValue(err);
    const enqueue = jest.fn().mockResolvedValue(undefined);
    const remove = jest.fn().mockResolvedValue(undefined);
    await expect(
      submitRefundPrepaidViaOutbox({
        eventId: EVENT,
        userId: USER,
        amount: 40000,
        method: 'transfer',
        isOnline: true,
        enqueue,
        remove,
        key: 'c1120000-0000-4000-8000-000000000098',
      }),
    ).resolves.toEqual({ outcome: 'rejected' });
    expect(remove).toHaveBeenCalled();
  });
});

import { OUTBOX_CLAIM_SETTLEMENT } from '../claimPaymentPayload';
import { submitClaimPaymentViaOutbox } from '../submitClaimPayment';

const mockClaim = jest.fn();
jest.mock('../api', () => ({
  claimSettlementPayment: (...a: unknown[]) => mockClaim(...a),
}));

const ITEM = 'a1090000-0000-4000-8000-000000000001';

describe('submitClaimPaymentViaOutbox (CLU-186 PR4)', () => {
  beforeEach(() => {
    mockClaim.mockReset();
  });

  it('온라인이면 송금했어요를 보내고 outbox를 비운다', async () => {
    mockClaim.mockResolvedValue(undefined);
    const enqueue = jest.fn();
    const remove = jest.fn();
    await expect(
      submitClaimPaymentViaOutbox({
        itemId: ITEM,
        isOnline: true,
        enqueue,
        remove,
        key: 'a1090000-0000-4000-8000-000000000099',
      }),
    ).resolves.toEqual({ outcome: 'sent' });
    expect(enqueue).toHaveBeenCalledWith(
      expect.objectContaining({ type: OUTBOX_CLAIM_SETTLEMENT }),
    );
    expect(mockClaim).toHaveBeenCalledWith(ITEM);
    expect(remove).toHaveBeenCalled();
  });

  it('오프라인이면 queued만 한다', async () => {
    const enqueue = jest.fn();
    await expect(
      submitClaimPaymentViaOutbox({
        itemId: ITEM,
        isOnline: false,
        enqueue,
        remove: jest.fn(),
      }),
    ).resolves.toEqual({ outcome: 'queued' });
    expect(mockClaim).not.toHaveBeenCalled();
  });
});

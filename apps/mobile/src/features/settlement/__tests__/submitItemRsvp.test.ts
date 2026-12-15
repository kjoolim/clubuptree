import { OUTBOX_ITEM_RSVP } from '../itemRsvpPayload';
import { submitItemRsvpViaOutbox } from '../submitItemRsvp';

const ITEM = 'a1090000-0000-4000-8000-000000000001';
const KEY = 'a1090000-0000-4000-8000-000000000099';

const mockSet = jest.fn();

jest.mock('../api', () => ({
  setEventItemRsvp: (...a: unknown[]) => mockSet(...a),
}));

describe('submitItemRsvpViaOutbox (CLU-186)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSet.mockResolvedValue(undefined);
  });

  it('온라인이면 보내고 큐에서 지운다', async () => {
    const enqueue = jest.fn();
    const remove = jest.fn();
    await expect(
      submitItemRsvpViaOutbox({
        itemId: ITEM,
        attending: false,
        guestCount: 0,
        guestNames: [],
        isOnline: true,
        enqueue,
        remove,
        key: KEY,
      }),
    ).resolves.toEqual({ outcome: 'sent' });
    expect(enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        id: KEY,
        type: OUTBOX_ITEM_RSVP,
        payload: expect.objectContaining({ item_id: ITEM, attending: false }),
      }),
    );
    expect(mockSet).toHaveBeenCalledWith(ITEM, false, 0, []);
    expect(remove).toHaveBeenCalledWith(KEY);
  });

  it('오프라인이면 queued만 남긴다', async () => {
    const enqueue = jest.fn();
    const remove = jest.fn();
    await expect(
      submitItemRsvpViaOutbox({
        itemId: ITEM,
        attending: true,
        isOnline: false,
        enqueue,
        remove,
        key: KEY,
      }),
    ).resolves.toEqual({ outcome: 'queued' });
    expect(mockSet).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });
});

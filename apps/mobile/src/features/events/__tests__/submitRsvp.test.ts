import { resetOutboxForTests } from '../../../lib/outbox';
import { OUTBOX_RSVP } from '../rsvpPayload';
import { submitRsvpViaOutbox } from '../submitRsvp';

const EVENT = 'e1111111-1111-4111-8111-111111111111';
const KEY = 'a1111111-1111-4111-8111-111111111111';

const mockRsvp = jest.fn();

jest.mock('../rsvpApi', () => ({
  rsvpEvent: (...args: unknown[]) => mockRsvp(...args),
}));

describe('T-021c submitRsvpViaOutbox', () => {
  const enqueue = jest.fn();
  const remove = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    resetOutboxForTests();
    enqueue.mockResolvedValue({});
    remove.mockResolvedValue(undefined);
  });

  it('온라인에서 보내면 아웃박스에 넣고 성공 후 지운다', async () => {
    mockRsvp.mockResolvedValue({ status: 'going', waitlist_pos: null });
    const result = await submitRsvpViaOutbox({
      eventId: EVENT,
      status: 'going',
      isOnline: true,
      enqueue,
      remove,
      key: KEY,
    });
    expect(enqueue).toHaveBeenCalledWith({
      id: KEY,
      idempotencyKey: KEY,
      type: OUTBOX_RSVP,
      payload: { event_id: EVENT, status: 'going', idempotency_key: KEY },
    });
    expect(mockRsvp).toHaveBeenCalledWith(EVENT, 'going', KEY);
    expect(remove).toHaveBeenCalledWith(KEY);
    expect(result).toEqual({
      outcome: 'sent',
      result: { status: 'going', waitlist_pos: null },
    });
  });

  it('오프라인이면 RPC 없이 queued로 남긴다', async () => {
    const result = await submitRsvpViaOutbox({
      eventId: EVENT,
      status: 'maybe',
      isOnline: false,
      enqueue,
      remove,
      key: KEY,
    });
    expect(enqueue).toHaveBeenCalled();
    expect(mockRsvp).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
    expect(result).toEqual({ outcome: 'queued' });
  });

  it('일시 실패면 큐에 남겨 queued를 돌린다', async () => {
    const err = new Error('NETWORK');
    err.name = 'NETWORK';
    mockRsvp.mockRejectedValue(err);
    const result = await submitRsvpViaOutbox({
      eventId: EVENT,
      status: 'not_going',
      isOnline: true,
      enqueue,
      remove,
      key: KEY,
    });
    expect(remove).not.toHaveBeenCalled();
    expect(result).toEqual({ outcome: 'queued' });
  });

  it('서버 거절이면 큐에서 지우고 rejected', async () => {
    const err = new Error('RSVP_CLOSED');
    err.name = 'RSVP_CLOSED';
    mockRsvp.mockRejectedValue(err);
    const result = await submitRsvpViaOutbox({
      eventId: EVENT,
      status: 'going',
      isOnline: true,
      enqueue,
      remove,
      key: KEY,
    });
    expect(remove).toHaveBeenCalledWith(KEY);
    expect(result).toEqual({ outcome: 'rejected' });
  });
});

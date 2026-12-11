import { OUTBOX_RSVP, rsvpPayloadSchema } from '../../events/rsvpPayload';
import { appOutboxTransport, OUTBOX_JOKGU_MATCH } from '../appOutbox';

const mockRsvp = jest.fn();
const mockSubmit = jest.fn();

jest.mock('../../events/rsvpApi', () => ({
  rsvpEvent: (...args: unknown[]) => mockRsvp(...args),
}));

jest.mock('../../matches/api', () => ({
  jokguMatchPayloadSchema: { parse: (p: unknown) => p },
  submitJokguMatch: (...args: unknown[]) => mockSubmit(...args),
}));

describe('T-021c appOutboxTransport', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('event.rsvp면 rsvpEvent를 호출한다', async () => {
    const payload = rsvpPayloadSchema.parse({
      event_id: 'e1111111-1111-4111-8111-111111111111',
      status: 'going',
      idempotency_key: 'a1111111-1111-4111-8111-111111111111',
    });
    mockRsvp.mockResolvedValue({ status: 'going', waitlist_pos: null });
    await appOutboxTransport({
      id: payload.idempotency_key,
      idempotencyKey: payload.idempotency_key,
      type: OUTBOX_RSVP,
      payload,
      status: 'pending',
      attempts: 0,
      createdAt: 1,
    });
    expect(mockRsvp).toHaveBeenCalledWith(
      payload.event_id,
      payload.status,
      payload.idempotency_key,
    );
    expect(mockSubmit).not.toHaveBeenCalled();
  });

  it('알 수 없는 type은 거절한다', async () => {
    await expect(
      appOutboxTransport({
        id: 'x',
        idempotencyKey: 'x',
        type: 'unknown',
        payload: {},
        status: 'pending',
        attempts: 0,
        createdAt: 1,
      }),
    ).rejects.toThrow('UNKNOWN_OUTBOX_TYPE');
  });

  it('족구 제출 type은 그대로 동작한다', async () => {
    mockSubmit.mockResolvedValue('m1');
    await appOutboxTransport({
      id: 'k',
      idempotencyKey: 'k',
      type: OUTBOX_JOKGU_MATCH,
      payload: { club_id: 'c' },
      status: 'pending',
      attempts: 0,
      createdAt: 1,
    });
    expect(mockSubmit).toHaveBeenCalled();
  });
});

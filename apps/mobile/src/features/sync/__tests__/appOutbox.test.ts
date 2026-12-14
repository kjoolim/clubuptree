import { OUTBOX_RSVP, rsvpPayloadSchema } from '../../events/rsvpPayload';
import { OUTBOX_EDIT_GOLF_SCORES } from '../../matches/golfHolePayload';
import {
  OUTBOX_SESSION_COURT_FINISH,
  OUTBOX_SESSION_UPDATE_SCORE,
} from '../../session/sessionPayload';
import {
  appOutboxTransport,
  OUTBOX_JOKGU_MATCH,
} from '../appOutbox';

const mockRsvp = jest.fn();
const mockSubmit = jest.fn();
const mockEditGolf = jest.fn();
const mockUpdateScore = jest.fn();
const mockCourtFinish = jest.fn();

jest.mock('../../events/rsvpApi', () => ({
  rsvpEvent: (...args: unknown[]) => mockRsvp(...args),
}));

jest.mock('../../matches/api', () => ({
  jokguMatchPayloadSchema: { parse: (p: unknown) => p },
  submitJokguMatch: (...args: unknown[]) => mockSubmit(...args),
  editGolfScores: (...args: unknown[]) => mockEditGolf(...args),
}));

jest.mock('../../session/api', () => ({
  updateScore: (...args: unknown[]) => mockUpdateScore(...args),
  courtFinish: (...args: unknown[]) => mockCourtFinish(...args),
  courtStart: jest.fn(),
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

  it('match.edit_golf_scores면 editGolfScores를 호출한다 (CLU-180)', async () => {
    mockEditGolf.mockResolvedValue(undefined);
    const matchId = '11111111-1111-4111-8111-111111111111';
    const userId = 'a0000000-0000-4000-8000-000000000001';
    const scores = [
      {
        user_id: userId,
        gross: 36,
        hole_scores: [4, 4, 4, 4, 4, 4, 4, 4, 4],
      },
    ];
    await appOutboxTransport({
      id: 'g',
      idempotencyKey: 'g',
      type: OUTBOX_EDIT_GOLF_SCORES,
      payload: { match_id: matchId, scores, reason: null },
      status: 'pending',
      attempts: 0,
      createdAt: 1,
    });
    expect(mockEditGolf).toHaveBeenCalledWith(matchId, scores, null);
  });

  it('session.update_score·court_finish를 해당 API로 보낸다 (T-134)', async () => {
    mockUpdateScore.mockResolvedValue(undefined);
    mockCourtFinish.mockResolvedValue(undefined);
    const gameId = '11111111-1111-4111-8111-111111111111';
    const sessionId = '22222222-2222-4222-8222-222222222222';
    await appOutboxTransport({
      id: 'a',
      idempotencyKey: 'a',
      type: OUTBOX_SESSION_UPDATE_SCORE,
      payload: { game_id: gameId, session_id: sessionId, scores: [{ t1: 1, t2: 0 }] },
      status: 'pending',
      attempts: 0,
      createdAt: 1,
    });
    expect(mockUpdateScore).toHaveBeenCalledWith(gameId, [{ t1: 1, t2: 0 }], null);
    await appOutboxTransport({
      id: 'b',
      idempotencyKey: 'b',
      type: OUTBOX_SESSION_COURT_FINISH,
      payload: { game_id: gameId, session_id: sessionId, scores: [{ t1: 21, t2: 19 }] },
      status: 'pending',
      attempts: 0,
      createdAt: 2,
    });
    expect(mockCourtFinish).toHaveBeenCalledWith(gameId, sessionId, [{ t1: 21, t2: 19 }]);
  });
});

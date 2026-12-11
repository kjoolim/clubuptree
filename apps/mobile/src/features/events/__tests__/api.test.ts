import { getEventForEdit, upsertEvent } from '../api';

const mockRpc = jest.fn();
const mockFrom = jest.fn();

jest.mock('../../../lib/supabase/client', () => ({
  getSupabase: () => ({
    rpc: (...args: unknown[]) => mockRpc(...args),
    from: (...args: unknown[]) => mockFrom(...args),
  }),
}));

const EVENT = 'e1111111-1111-4111-8111-111111111111';
const CLUB = 'c1111111-1111-4111-8111-111111111111';
const MEMBER = 'b2222222-2222-4222-8222-222222222222';

describe('upsertEvent', () => {
  beforeEach(() => mockRpc.mockReset());

  it('upsert_event RPC를 호출한다', async () => {
    mockRpc.mockResolvedValue({ data: EVENT, error: null });
    const id = await upsertEvent({
      club_id: CLUB,
      title: '토요 정모',
      starts_at: '2026-12-12T01:00:00.000Z',
      capacity: 16,
      recurrence: 'FREQ=WEEKLY;BYDAY=SA',
    });
    expect(id).toBe(EVENT);
    expect(mockRpc).toHaveBeenCalledWith(
      'upsert_event',
      expect.objectContaining({
        p_event: expect.objectContaining({ title: '토요 정모', capacity: 16 }),
      }),
    );
  });

  it('월례회·골프 정보·진행자를 함께 보낸다', async () => {
    mockRpc.mockResolvedValue({ data: EVENT, error: null });
    await upsertEvent({
      club_id: CLUB,
      kind: 'tournament',
      title: '월례회',
      starts_at: '2026-12-19T22:00:00.000Z',
      place_url: '',
      round_kind: 'field',
      course_name: '자이 CC',
      tee_time: '2026-12-19T22:12:00.000Z',
      facilitator_ids: [MEMBER],
    });
    expect(mockRpc).toHaveBeenCalledWith('upsert_event', {
      p_event: expect.objectContaining({
        kind: 'tournament',
        place_url: null,
        round_kind: 'field',
        facilitator_ids: [MEMBER],
      }),
    });
  });

  it('http(s)가 아닌 지도 링크는 보내기 전에 거부한다', async () => {
    await expect(
      upsertEvent({ club_id: CLUB, title: 't', starts_at: 'x', place_url: 'javascript:1' }),
    ).rejects.toThrow();
    expect(mockRpc).not.toHaveBeenCalled();
  });
});

describe('getEventForEdit', () => {
  it('일정과 진행자를 읽어 합친다', async () => {
    const eventRow = {
      id: EVENT,
      club_id: CLUB,
      kind: 'tournament',
      title: '월례회',
      starts_at: '2026-12-19T22:00:00+00:00',
      ends_at: null,
      place_id: null,
      place_name: null,
      place_url: null,
      capacity: null,
      rsvp_deadline: null,
      round_kind: 'screen',
      course_name: null,
      tee_time: null,
    };
    mockFrom.mockImplementation((table: string) =>
      table === 'events'
        ? { select: () => ({ eq: () => ({ single: () => Promise.resolve({ data: eventRow, error: null }) }) }) }
        : { select: () => ({ eq: () => Promise.resolve({ data: [{ user_id: MEMBER }], error: null }) }) },
    );
    await expect(getEventForEdit(EVENT)).resolves.toEqual({
      ...eventRow,
      facilitator_ids: [MEMBER],
    });
  });
});

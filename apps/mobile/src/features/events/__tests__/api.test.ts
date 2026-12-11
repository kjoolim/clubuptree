import {
  cancelEvent,
  createSeries,
  getEventForEdit,
  listScopeEvents,
  listSeries,
  updateSeries,
  upsertEvent,
} from '../api';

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
      series_id: null,
      overridden: [],
      cancelled_at: null,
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

const SERIES = 'a9999999-9999-4999-8999-999999999999';
const SERIES2 = 'a8888888-8888-4888-8888-888888888888';

describe('createSeries (T-020c)', () => {
  beforeEach(() => mockRpc.mockReset());

  const input = {
    club_id: CLUB,
    rrule: 'FREQ=MONTHLY;BYDAY=3SU',
    dtstart_local: '2027-01-17T07:30:00',
    until_date: '2027-12-31',
    max_count: null,
    template: {
      title: '굿샷 월례회',
      kind: 'tournament' as const,
      duration_min: 300,
      place_id: null,
      place_name: '솔빛CC',
      place_url: null,
      capacity: 24,
      rsvp_deadline_offset_min: 810,
      round_kind: 'field' as const,
      course_name: null,
      tee_offset_min: 12,
      facilitator_ids: [MEMBER],
    },
  };

  it('create_series RPC로 보내고 결과를 검증한다', async () => {
    mockRpc.mockResolvedValue({ data: { series_id: SERIES, event_ids: [EVENT] }, error: null });
    await expect(createSeries(input)).resolves.toEqual({ series_id: SERIES, event_ids: [EVENT] });
    expect(mockRpc).toHaveBeenCalledWith('create_series', { p_series: input });
  });

  it('서버 오류·이상한 응답은 그대로 실패한다', async () => {
    mockRpc.mockResolvedValue({ data: null, error: new Error('VALIDATION_FAILED') });
    await expect(createSeries(input)).rejects.toThrow('VALIDATION_FAILED');
    mockRpc.mockResolvedValue({ data: { series_id: SERIES, event_ids: [] }, error: null });
    await expect(createSeries(input)).rejects.toThrow();
  });

  it('형식이 틀린 시작 시각은 보내기 전에 거부한다', async () => {
    await expect(createSeries({ ...input, dtstart_local: '2027-01-17 07:30' })).rejects.toThrow();
    expect(mockRpc).not.toHaveBeenCalled();
  });
});

describe('listSeries (SCR-439)', () => {
  const NOW = new Date('2027-03-01T00:00:00.000Z');

  function mockTables(seriesRows: unknown[], upcoming: unknown[]) {
    const calls: Record<string, unknown[]> = {};
    mockFrom.mockImplementation((table: string) => {
      const chain: Record<string, (...a: unknown[]) => unknown> = {};
      const result =
        table === 'event_series'
          ? { data: seriesRows, error: null }
          : { data: upcoming, error: null };
      for (const m of ['select', 'eq', 'is', 'in', 'gte', 'gt']) {
        chain[m] = (...a: unknown[]) => {
          calls[`${table}.${m}`] = a;
          return chain;
        };
      }
      chain.order = (...a: unknown[]) => {
        calls[`${table}.order`] = a;
        return Promise.resolve(result);
      };
      return chain;
    });
    return calls;
  }

  it('끝내지 않은 시리즈마다 다음 날짜와 남은 횟수를 붙인다', async () => {
    const calls = mockTables(
      [
        {
          id: SERIES,
          rrule: 'FREQ=MONTHLY;BYDAY=3SU',
          dtstart_local: '2027-01-17T07:30:00',
          until_date: '2027-12-31',
          max_count: null,
          template: { title: '굿샷 월례회', capacity: 24 },
        },
        {
          id: SERIES2,
          rrule: 'FREQ=WEEKLY;INTERVAL=1;BYDAY=SA',
          dtstart_local: '2027-01-02T08:00:00',
          until_date: null,
          max_count: null,
          template: { title: '토요 정모' },
        },
      ],
      [
        { id: EVENT, series_id: SERIES, starts_at: '2027-03-20T22:30:00+00:00' },
        { id: MEMBER, series_id: SERIES, starts_at: '2027-04-17T22:30:00+00:00' },
      ],
    );
    await expect(listSeries(CLUB, NOW)).resolves.toEqual([
      {
        id: SERIES,
        title: '굿샷 월례회',
        rrule: 'FREQ=MONTHLY;BYDAY=3SU',
        time: '07:30',
        continuous: false,
        nextAt: '2027-03-20T22:30:00+00:00',
        nextEventId: EVENT,
        remaining: 2,
      },
      {
        id: SERIES2,
        title: '토요 정모',
        rrule: 'FREQ=WEEKLY;INTERVAL=1;BYDAY=SA',
        time: '08:00',
        continuous: true,
        nextAt: null,
        nextEventId: null,
        remaining: 0,
      },
    ]);
    expect(calls['event_series.eq']).toEqual(['club_id', CLUB]);
    expect(calls['event_series.is']).toEqual(['ended_at', null]);
    expect(calls['events.in']).toEqual(['series_id', [SERIES, SERIES2]]);
    expect(calls['events.gte']).toEqual(['starts_at', NOW.toISOString()]);
    expect(calls['events.is']).toEqual(['cancelled_at', null]);
  });

  it('시리즈가 없으면 일정은 읽지 않는다', async () => {
    const calls = mockTables([], []);
    await expect(listSeries(CLUB, NOW)).resolves.toEqual([]);
    expect(calls['events.select']).toBeUndefined();
  });
});

describe('updateSeries·cancelEvent·listScopeEvents (T-020d, FR-A32)', () => {
  beforeEach(() => {
    mockRpc.mockReset();
    mockFrom.mockReset();
  });

  it('update_series로 범위와 바뀐 항목만 보낸다', async () => {
    mockRpc.mockResolvedValue({
      data: { updated: 5, recreated: 0, cancelled: 0, skipped_with_records: 1, series_id: SERIES },
      error: null,
    });
    await expect(updateSeries(EVENT, 'following', { time: '08:00' })).resolves.toEqual({
      updated: 5,
      recreated: 0,
      cancelled: 0,
      skipped_with_records: 1,
    });
    expect(mockRpc).toHaveBeenCalledWith('update_series', {
      p_event_id: EVENT,
      p_scope: 'following',
      p_patch: { time: '08:00' },
      p_overwrite_overridden: false,
    });
  });

  it('모르는 항목·틀린 시각은 보내기 전에 거부한다', async () => {
    await expect(updateSeries(EVENT, 'this', { time: '8시' })).rejects.toThrow();
    await expect(
      updateSeries(EVENT, 'this', { rrule: 'FREQ=DAILY' } as unknown as { time: string }),
    ).rejects.toThrow();
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('cancel_event: 사유는 다듬고 비우면 null', async () => {
    mockRpc.mockResolvedValue({ data: { cancelled: 1, skipped_with_records: 0 }, error: null });
    await cancelEvent(EVENT, 'this', '  골프장 사정 ');
    expect(mockRpc).toHaveBeenLastCalledWith('cancel_event', {
      p_event_id: EVENT,
      p_scope: 'this',
      p_reason: '골프장 사정',
    });
    await cancelEvent(EVENT, 'following', '   ');
    expect(mockRpc).toHaveBeenLastCalledWith('cancel_event', {
      p_event_id: EVENT,
      p_scope: 'following',
      p_reason: null,
    });
    await expect(cancelEvent(EVENT, 'this', 'x'.repeat(201))).rejects.toThrow();
  });

  it('범위 시트 숫자용 회차: 따로 고친 일정·응답자(참석·대기·미정)', async () => {
    const chain: Record<string, (...a: unknown[]) => unknown> = {};
    for (const m of ['select', 'eq', 'is', 'gt']) chain[m] = () => chain;
    chain.order = () =>
      Promise.resolve({
        data: [
          {
            id: EVENT,
            starts_at: '2027-02-20T22:30:00+00:00',
            series_index: 2,
            overridden: ['place'],
            event_rsvps: [
              { user_id: MEMBER, status: 'going' },
              { user_id: CLUB, status: 'not_going' },
            ],
          },
        ],
        error: null,
      });
    mockFrom.mockReturnValue(chain);
    await expect(listScopeEvents(SERIES, new Date('2027-01-01T00:00:00Z'))).resolves.toEqual([
      {
        id: EVENT,
        startsAt: '2027-02-20T22:30:00+00:00',
        seriesIndex: 2,
        overridden: true,
        responders: [MEMBER],
      },
    ]);
  });
});

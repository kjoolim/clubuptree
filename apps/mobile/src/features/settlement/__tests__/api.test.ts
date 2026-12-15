import { listEventItems, upsertEventItem } from '../api';

const mockRpc = jest.fn();

jest.mock('../../../lib/supabase/client', () => ({
  getSupabase: () => ({
    rpc: (...args: unknown[]) => mockRpc(...args),
  }),
}));

describe('settlement api', () => {
  beforeEach(() => {
    mockRpc.mockReset();
  });

  it('listEventItems는 zod로 검증한다', async () => {
    mockRpc.mockResolvedValue({
      data: [
        {
          id: 'a1090000-0000-4000-8000-000000000001',
          event_id: 'a1090000-0000-4000-8000-000000000010',
          kind: 'round',
          title: '라운드',
          sort_order: 0,
          attending_count: 2,
          guest_count: 0,
          my_attending: true,
        },
      ],
      error: null,
    });
    const rows = await listEventItems('a1090000-0000-4000-8000-000000000010');
    expect(rows).toHaveLength(1);
    expect(rows[0]?.kind).toBe('round');
    expect(mockRpc).toHaveBeenCalledWith('list_event_items', {
      p_event_id: 'a1090000-0000-4000-8000-000000000010',
    });
  });

  it('upsertEventItem은 uuid를 반환한다', async () => {
    mockRpc.mockResolvedValue({
      data: 'a1090000-0000-4000-8000-000000000002',
      error: null,
    });
    const id = await upsertEventItem({
      event_id: 'a1090000-0000-4000-8000-000000000010',
      kind: 'lunch',
      title: '점심',
    });
    expect(id).toBe('a1090000-0000-4000-8000-000000000002');
  });
});

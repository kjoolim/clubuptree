import { listClubSwitchCards } from '../clubSwitchApi';

const mockRpc = jest.fn();

jest.mock('../../../lib/supabase/client', () => ({
  getSupabase: () => ({ rpc: mockRpc }),
}));

describe('listClubSwitchCards', () => {
  beforeEach(() => {
    mockRpc.mockReset();
  });

  it('RPC 응답을 검증해 카드 목록을 돌려준다', async () => {
    mockRpc.mockResolvedValue({
      data: [
        {
          id: 'c1111111-1111-4111-8111-111111111111',
          name: '굿샷',
          sport: 'golf',
          role: 'owner',
          level: 3,
          next_event: {
            title: '월례회',
            starts_at: '2099-01-01T00:00:00Z',
            place_name: null,
          },
          unanswered_event_count: 1,
          pending_join_count: 0,
        },
      ],
      error: null,
    });

    const rows = await listClubSwitchCards();
    expect(mockRpc).toHaveBeenCalledWith('list_club_switch_cards');
    expect(rows).toHaveLength(1);
    expect(rows[0]?.name).toBe('굿샷');
    expect(rows[0]?.unanswered_event_count).toBe(1);
  });

  it('오류면 던진다', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { message: 'FORBIDDEN' } });
    await expect(listClubSwitchCards()).rejects.toEqual({ message: 'FORBIDDEN' });
  });
});

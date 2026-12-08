import { upsertEvent } from '../api';

const mockRpc = jest.fn();

jest.mock('../../../lib/supabase/client', () => ({
  getSupabase: () => ({ rpc: (...args: unknown[]) => mockRpc(...args) }),
}));

describe('upsertEvent', () => {
  beforeEach(() => mockRpc.mockReset());

  it('upsert_event RPC를 호출한다', async () => {
    mockRpc.mockResolvedValue({ data: 'e1111111-1111-4111-8111-111111111111', error: null });
    const id = await upsertEvent({
      club_id: 'c1111111-1111-4111-8111-111111111111',
      title: '토요 정모',
      starts_at: '2026-12-12T01:00:00.000Z',
      capacity: 16,
      recurrence: 'FREQ=WEEKLY;BYDAY=SA',
    });
    expect(id).toBe('e1111111-1111-4111-8111-111111111111');
    expect(mockRpc).toHaveBeenCalledWith(
      'upsert_event',
      expect.objectContaining({
        p_event: expect.objectContaining({ title: '토요 정모', capacity: 16 }),
      }),
    );
  });
});

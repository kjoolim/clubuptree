import { createClub } from '../api';

const mockRpc = jest.fn();

jest.mock('../../../lib/supabase/client', () => ({
  getSupabase: () => ({
    rpc: (...args: unknown[]) => mockRpc(...args),
  }),
}));

describe('TC-APP-CLUB-01 createClub', () => {
  beforeEach(() => mockRpc.mockReset());

  it('RPC create_club에 이름·종목·템플릿·setup을 넘긴다', async () => {
    mockRpc.mockResolvedValue({
      data: 'c1111111-1111-4111-8111-111111111111',
      error: null,
    });

    const id = await createClub({
      name: '굿샷',
      sport: 'golf',
      region: '서울',
      template: 'event_first',
      setup: { operation_mode: 'roster', term_name: '2026년 운영진' },
    });

    expect(id).toBe('c1111111-1111-4111-8111-111111111111');
    expect(mockRpc).toHaveBeenCalledWith('create_club', {
      p_name: '굿샷',
      p_sport: 'golf',
      p_region: '서울',
      p_country: 'KR',
      p_template: 'event_first',
      p_setup: { operation_mode: 'roster', term_name: '2026년 운영진' },
    });
  });
});

import { __setSupabaseForTest } from '../../../lib/supabase/client';
import { getTournamentStandings, submitBulkResults } from '../api';

describe('tournament api', () => {
  afterEach(() => {
    __setSupabaseForTest(null);
  });

  it('submitBulkResults FORBIDDEN', async () => {
    __setSupabaseForTest({
      rpc: async () => ({ data: null, error: { message: 'FORBIDDEN' } }),
    } as never);
    await expect(
      submitBulkResults('11111111-1111-4111-8111-111111111111', []),
    ).rejects.toMatchObject({ name: 'FORBIDDEN' });
  });

  it('getTournamentStandings parses rows', async () => {
    __setSupabaseForTest({
      rpc: async () => ({
        data: [
          {
            rank: 1,
            user_id: '11111111-1111-4111-8111-111111111111',
            name: 'A',
            gross: 85,
            handicap: 10,
            handicap_metric: 'handicap_screen',
            net: 75,
          },
        ],
        error: null,
      }),
    } as never);
    const rows = await getTournamentStandings('22222222-2222-4222-8222-222222222222', 'net');
    expect(rows[0]?.net).toBe(75);
  });
});
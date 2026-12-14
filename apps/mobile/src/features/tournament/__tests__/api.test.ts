import { __setSupabaseForTest } from '../../../lib/supabase/client';
import { getTournamentStandings, submitBulkResults, submitBulkScorecard } from '../api';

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

  it('submitBulkScorecard NEED_OVERWRITE', async () => {
    __setSupabaseForTest({
      rpc: async () => ({ data: null, error: { message: 'NEED_OVERWRITE' } }),
    } as never);
    await expect(
      submitBulkScorecard('11111111-1111-4111-8111-111111111111', {
        round_kind: 'screen',
        course_name: 'A',
        holes: 18,
        par: 72,
        rows: [{ user_id: '22222222-2222-4222-8222-222222222222', gross: 85 }],
      }),
    ).rejects.toMatchObject({ name: 'NEED_OVERWRITE' });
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
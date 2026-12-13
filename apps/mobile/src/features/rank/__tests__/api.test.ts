import { __setSupabaseForTest } from '../../../lib/supabase/client';
import { getLeaderboard, getMemberStats } from '../api';

describe('rank api', () => {
  afterEach(() => {
    __setSupabaseForTest(null);
  });

  it('getLeaderboard handicap_screen metric', async () => {
    __setSupabaseForTest({
      rpc: async (_name: string, _args: Record<string, unknown>) => ({
        data: [
          {
            rank: 1,
            user: { id: '11111111-1111-4111-8111-111111111111', nickname: 'A' },
            value: 8.4,
            games: 3,
            provisional: false,
            delta_30d: -0.2,
          },
        ],
        error: null,
      }),
    } as never);
    const rows = await getLeaderboard('22222222-2222-4222-8222-222222222222', {
      metric: 'handicap_screen',
    });
    expect(rows[0]?.value).toBe(8.4);
  });

  it('getMemberStats parses golf recent_rounds', async () => {
    __setSupabaseForTest({
      rpc: async () => ({
        data: {
          rating_series: [],
          recent: [],
          head_to_head: [],
          stats: {
            games: 3,
            wins: 0,
            losses: 0,
            win_rate: 0,
            avg_gross: 88.3,
            best_gross: 85,
            recent_rounds: [
              {
                match_id: '33333333-3333-4333-8333-333333333333',
                played_at: '2026-01-02T00:00:00Z',
                gross: 87,
                round_kind: 'screen',
              },
            ],
          },
        },
        error: null,
      }),
    } as never);
    const stats = await getMemberStats(
      '22222222-2222-4222-8222-222222222222',
      '11111111-1111-4111-8111-111111111111',
      'golf',
    );
    expect(stats.stats.best_gross).toBe(85);
    expect(stats.stats.recent_rounds?.[0]?.gross).toBe(87);
  });
});
import { invokeTeamsBalance, saveTeamSheet } from '../api';
import { __setSupabaseForTest } from '../../../lib/supabase/client';

describe('teams api', () => {
  afterEach(() => {
    __setSupabaseForTest(null);
  });

  it('saveTeamSheet CONFLICT_VERSION', async () => {
    __setSupabaseForTest({
      rpc: async () => ({ data: null, error: { message: 'CONFLICT_VERSION' } }),
    } as never);
    await expect(
      saveTeamSheet({
        event_id: '11111111-1111-4111-8111-111111111111',
        mode: 'manual',
        team_count: 2,
        slots: [],
      }),
    ).rejects.toMatchObject({ name: 'CONFLICT_VERSION' });
  });

  it('invokeTeamsBalance parses response', async () => {
    __setSupabaseForTest({
      functions: {
        invoke: async () => ({
          data: {
            seed: 1,
            teams: [
              { team_no: 1, player_ids: ['11111111-1111-4111-8111-111111111111'], avg_rating: 1500 },
              { team_no: 2, player_ids: ['22222222-2222-4222-8222-222222222222'], avg_rating: 1500 },
            ],
            spread: 0,
            repeat_pairs: 0,
            constraint_violations: 0,
          },
          error: null,
        }),
      },
    } as never);
    const r = await invokeTeamsBalance({
      event_id: '11111111-1111-4111-8111-111111111111',
      team_count: 2,
      player_ids: [
        '11111111-1111-4111-8111-111111111111',
        '22222222-2222-4222-8222-222222222222',
      ],
    });
    expect(r.seed).toBe(1);
    expect(r.spread).toBe(0);
  });
});

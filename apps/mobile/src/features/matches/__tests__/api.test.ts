import { submitJokguMatch } from '../api';
import { __setSupabaseForTest } from '../../../lib/supabase/client';

describe('matches api', () => {
  afterEach(() => {
    __setSupabaseForTest(null);
  });

  it('VALIDATION_FAILED maps error name', async () => {
    __setSupabaseForTest({
      rpc: async () => ({ data: null, error: { message: 'VALIDATION_FAILED' } }),
    } as never);
    await expect(
      submitJokguMatch({
        club_id: '11111111-1111-4111-8111-111111111111',
        side1: ['11111111-1111-4111-8111-111111111111'],
        side2: ['22222222-2222-4222-8222-222222222222'],
        sets: [{ s1: 15, s2: 14 }],
        idempotency_key: '33333333-3333-4333-8333-333333333333',
      }),
    ).rejects.toMatchObject({ name: 'VALIDATION_FAILED' });
  });
});

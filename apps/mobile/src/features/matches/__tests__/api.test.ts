import { submitGolfRound, submitJokguMatch } from '../api';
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

  it('submitGolfRound calls rpc and returns match id', async () => {
    const rpc = jest.fn(async () => ({
      data: '44444444-4444-4444-8444-444444444444',
      error: null,
    }));
    __setSupabaseForTest({ rpc } as never);
    const id = await submitGolfRound({
      club_id: '11111111-1111-4111-8111-111111111111',
      round_kind: 'screen',
      course_name: 'Test CC',
      holes: 18,
      par: 72,
      scores: [{ user_id: '11111111-1111-4111-8111-111111111111', gross: 90 }],
      idempotency_key: '33333333-3333-4333-8333-333333333333',
    });
    expect(id).toBe('44444444-4444-4444-8444-444444444444');
    expect(rpc).toHaveBeenCalledWith('submit_golf_round', {
      p_payload: expect.objectContaining({ course_name: 'Test CC' }),
    });
  });

  it('submitGolfRound VALIDATION_FAILED maps error name', async () => {
    __setSupabaseForTest({
      rpc: async () => ({ data: null, error: { message: 'VALIDATION_FAILED' } }),
    } as never);
    await expect(
      submitGolfRound({
        club_id: '11111111-1111-4111-8111-111111111111',
        round_kind: 'field',
        course_name: 'X',
        holes: 9,
        par: 36,
        scores: [{ user_id: '11111111-1111-4111-8111-111111111111', gross: 50 }],
        idempotency_key: '33333333-3333-4333-8333-333333333333',
      }),
    ).rejects.toMatchObject({ name: 'VALIDATION_FAILED' });
  });
});

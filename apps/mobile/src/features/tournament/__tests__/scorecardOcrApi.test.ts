import { __setSupabaseForTest } from '../../../lib/supabase/client';
import { recognizeScorecardPhotos, ScorecardOcrError } from '../scorecardOcrApi';

describe('scorecardOcrApi', () => {
  afterEach(() => {
    __setSupabaseForTest(null);
  });

  it('성공 응답을 파싱한다', async () => {
    __setSupabaseForTest({
      functions: {
        invoke: async () => ({
          data: {
            rows: [
              {
                name: '김민수',
                holes: Array(18).fill(5),
                total: 90,
              },
            ],
            remaining: 18,
          },
          error: null,
        }),
      },
    } as never);
    const out = await recognizeScorecardPhotos({
      eventId: '11111111-1111-4111-8111-111111111111',
      holes: 18,
      attendees: [{ user_id: '22222222-2222-4222-8222-222222222222', name: '김민수' }],
      images: [{ mime: 'image/jpeg', data_base64: 'AAAA' }],
    });
    expect(out.rows).toHaveLength(1);
    expect(out.remaining).toBe(18);
  });

  it('RATE_LIMITED를 에러로 올린다', async () => {
    __setSupabaseForTest({
      functions: {
        invoke: async () => ({
          data: {
            error: { code: 'RATE_LIMITED', message_key: 'tournament.bulk.ocr.error.rateLimited' },
          },
          error: null,
        }),
      },
    } as never);
    await expect(
      recognizeScorecardPhotos({
        eventId: '11111111-1111-4111-8111-111111111111',
        holes: 18,
        attendees: [{ user_id: '22222222-2222-4222-8222-222222222222', name: '김민수' }],
        images: [{ mime: 'image/jpeg', data_base64: 'AAAA' }],
      }),
    ).rejects.toBeInstanceOf(ScorecardOcrError);
  });
});

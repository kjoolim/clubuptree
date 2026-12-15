import { __setSupabaseForTest } from '../../../lib/supabase/client';
import {
  __resetScorecardOcrCachesForTest,
  computeOcrResizeSize,
  prepareOcrImage,
  recognizeScorecardPhotos,
  ScorecardOcrError,
} from '../scorecardOcrApi';

describe('scorecardOcrApi', () => {
  afterEach(() => {
    __setSupabaseForTest(null);
    __resetScorecardOcrCachesForTest();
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
      images: [{ mime: 'image/jpeg', data_base64: 'AAAA', sha256: 'a'.repeat(64) }],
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
        images: [{ mime: 'image/jpeg', data_base64: 'AAAA', sha256: 'b'.repeat(64) }],
      }),
    ).rejects.toBeInstanceOf(ScorecardOcrError);
  });

  it('computeOcrResizeSize는 긴 변 2000과 비율을 유지한다', () => {
    expect(computeOcrResizeSize(4000, 3000)).toEqual({ width: 2000, height: 1500 });
    expect(computeOcrResizeSize(3000, 4000)).toEqual({ width: 1500, height: 2000 });
    expect(computeOcrResizeSize(1600, 900)).toEqual({ width: 1600, height: 900 });
    expect(computeOcrResizeSize(2000, 2000)).toEqual({ width: 2000, height: 2000 });
  });

  it('prepareOcrImage는 긴 변 2000·JPEG 0.8로 처리한다', async () => {
    const process = jest.fn(async (_input: Blob, options: {
      maxWidth: number;
      maxHeight: number;
      quality: number;
      mimeType?: string;
    }) => {
      expect(options.maxWidth).toBe(2000);
      expect(options.maxHeight).toBe(2000);
      expect(options.quality).toBe(0.8);
      expect(options.mimeType).toBe('image/jpeg');
      return new Blob([new Uint8Array(1200)], { type: 'image/jpeg' });
    });
    const sha256 = jest.fn(async () => 'c'.repeat(64));
    const out = await prepareOcrImage(new Blob(['raw'], { type: 'image/png' }), {
      process,
      sha256,
    });
    expect(process).toHaveBeenCalledTimes(1);
    expect(out.mime).toBe('image/jpeg');
    expect(out.sha256).toBe('c'.repeat(64));
    expect(out.data_base64.length).toBeGreaterThan(0);
  });

  it('축소 후 8MB 초과면 tooLarge로 거부한다', async () => {
    const big = new Uint8Array(8 * 1024 * 1024 + 1);
    await expect(
      prepareOcrImage(new Blob(['src'], { type: 'image/jpeg' }), {
        process: async () => new Blob([big], { type: 'image/jpeg' }),
        sha256: async () => 'd'.repeat(64),
      }),
    ).rejects.toMatchObject({ name: 'VALIDATION_FAILED', message: 'tournament.bulk.ocr.error.tooLarge' });
  });

  it('같은 축소본 SHA-256 재요청은 캐시 히트로 Edge를 호출하지 않는다', async () => {
    const invoke = jest.fn(async () => ({
      data: {
        rows: [{ name: '김민수', holes: Array(18).fill(5), total: 90 }],
        remaining: 17,
      },
      error: null,
    }));
    __setSupabaseForTest({ functions: { invoke } } as never);

    const images = [{ mime: 'image/jpeg' as const, data_base64: 'AAAA', sha256: 'e'.repeat(64) }];
    const first = await recognizeScorecardPhotos({
      eventId: '11111111-1111-4111-8111-111111111111',
      holes: 18,
      attendees: [{ user_id: '22222222-2222-4222-8222-222222222222', name: '김민수' }],
      images,
    });
    const second = await recognizeScorecardPhotos({
      eventId: '11111111-1111-4111-8111-111111111111',
      holes: 18,
      attendees: [{ user_id: '22222222-2222-4222-8222-222222222222', name: '김민수' }],
      images,
    });

    expect(invoke).toHaveBeenCalledTimes(1);
    expect(first.rows[0]?.name).toBe('김민수');
    expect(second.rows[0]?.name).toBe('김민수');
    expect(second.remaining).toBe(17);
  });
});

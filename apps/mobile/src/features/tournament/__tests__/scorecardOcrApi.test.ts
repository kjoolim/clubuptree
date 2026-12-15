import { __setSupabaseForTest } from '../../../lib/supabase/client';
import {
  __resetScorecardOcrCachesForTest,
  computeOcrResizeSize,
  OCR_QUALITY_PRESETS,
  ocrResultCacheKey,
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
      images: [
        { mime: 'image/jpeg', data_base64: 'AAAA', sha256: 'a'.repeat(64), quality: 'standard' },
      ],
      quality: 'standard',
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
        images: [
          { mime: 'image/jpeg', data_base64: 'AAAA', sha256: 'b'.repeat(64), quality: 'standard' },
        ],
        quality: 'standard',
      }),
    ).rejects.toBeInstanceOf(ScorecardOcrError);
  });

  it('옵션별 긴 변 크기·비율을 유지한다', () => {
    expect(OCR_QUALITY_PRESETS.standard).toEqual({ maxLongSide: 2000, quality: 0.8 });
    expect(OCR_QUALITY_PRESETS.high).toEqual({ maxLongSide: 3200, quality: 0.9 });
    expect(computeOcrResizeSize(4000, 3000, 2000)).toEqual({ width: 2000, height: 1500 });
    expect(computeOcrResizeSize(4800, 3600, 3200)).toEqual({ width: 3200, height: 2400 });
    expect(computeOcrResizeSize(3000, 4000, 2000)).toEqual({ width: 1500, height: 2000 });
    expect(computeOcrResizeSize(1600, 900, 2000)).toEqual({ width: 1600, height: 900 });
  });

  it('표준은 긴 변 2000·JPEG 0.8로 1회 처리한다', async () => {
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
    const out = await prepareOcrImage(new Blob(['raw'], { type: 'image/png' }), 'standard', {
      process,
      sha256: async () => 'c'.repeat(64),
    });
    expect(process).toHaveBeenCalledTimes(1);
    expect(out.mime).toBe('image/jpeg');
    expect(out.quality).toBe('standard');
    expect(out.sha256).toBe('c'.repeat(64));
  });

  it('고화질은 긴 변 3200·JPEG 0.9로 시작하고 8MB 초과 시 품질을 낮춰 재시도한다', async () => {
    const qualities: number[] = [];
    const big = new Uint8Array(8 * 1024 * 1024 + 10);
    const ok = new Uint8Array(1000);
    const process = jest.fn(async (_input: Blob, options: { quality: number; maxWidth: number }) => {
      expect(options.maxWidth).toBe(3200);
      qualities.push(options.quality);
      if (options.quality > 0.7) {
        return new Blob([big], { type: 'image/jpeg' });
      }
      return new Blob([ok], { type: 'image/jpeg' });
    });
    const out = await prepareOcrImage(new Blob(['raw'], { type: 'image/jpeg' }), 'high', {
      process,
      sha256: async () => 'd'.repeat(64),
    });
    expect(qualities[0]).toBe(0.9);
    expect(qualities).toContain(0.8);
    expect(qualities).toContain(0.7);
    expect(qualities.at(-1)).toBe(0.7);
    expect(process.mock.calls.length).toBeGreaterThanOrEqual(3);
    expect(out.quality).toBe('high');
    expect(out.sha256).toBe('d'.repeat(64));
  });

  it('고화질도 품질을 낮춰도 8MB를 넘으면 거부한다', async () => {
    const big = new Uint8Array(8 * 1024 * 1024 + 1);
    const process = jest.fn(async () => new Blob([big], { type: 'image/jpeg' }));
    await expect(
      prepareOcrImage(new Blob(['src'], { type: 'image/jpeg' }), 'high', {
        process,
        sha256: async () => 'e'.repeat(64),
      }),
    ).rejects.toMatchObject({
      name: 'VALIDATION_FAILED',
      message: 'tournament.bulk.ocr.error.tooLarge',
    });
    expect(process.mock.calls.length).toBeGreaterThan(1);
  });

  it('표준은 8MB 초과 시 재시도 없이 거부한다', async () => {
    const big = new Uint8Array(8 * 1024 * 1024 + 1);
    const process = jest.fn(async () => new Blob([big], { type: 'image/jpeg' }));
    await expect(
      prepareOcrImage(new Blob(['src'], { type: 'image/jpeg' }), 'standard', {
        process,
        sha256: async () => 'f'.repeat(64),
      }),
    ).rejects.toMatchObject({
      name: 'VALIDATION_FAILED',
      message: 'tournament.bulk.ocr.error.tooLarge',
    });
    expect(process).toHaveBeenCalledTimes(1);
  });

  it('캐시 키는 축소본 SHA-256과 옵션을 포함한다', () => {
    const sha = 'a'.repeat(64);
    expect(ocrResultCacheKey([{ sha256: sha }], 'standard')).toBe(`admin|standard|${sha}`);
    expect(ocrResultCacheKey([{ sha256: sha }], 'high')).toBe(`admin|high|${sha}`);
    expect(ocrResultCacheKey([{ sha256: sha }], 'standard')).not.toBe(
      ocrResultCacheKey([{ sha256: sha }], 'high'),
    );
    expect(ocrResultCacheKey([{ sha256: sha }], 'standard', 'member')).toBe(
      `member|standard|${sha}`,
    );
    expect(ocrResultCacheKey([{ sha256: sha }], 'standard', 'admin')).not.toBe(
      ocrResultCacheKey([{ sha256: sha }], 'standard', 'member'),
    );
  });

  it('같은 SHA·옵션 재요청은 캐시 히트, 옵션이 다르면 Edge를 다시 호출한다', async () => {
    const invoke = jest.fn(async () => ({
      data: {
        rows: [{ name: '김민수', holes: Array(18).fill(5), total: 90 }],
        remaining: 17,
      },
      error: null,
    }));
    __setSupabaseForTest({ functions: { invoke } } as never);

    const images = [
      { mime: 'image/jpeg' as const, data_base64: 'AAAA', sha256: 'e'.repeat(64), quality: 'standard' as const },
    ];
    await recognizeScorecardPhotos({
      eventId: '11111111-1111-4111-8111-111111111111',
      holes: 18,
      attendees: [{ user_id: '22222222-2222-4222-8222-222222222222', name: '김민수' }],
      images,
      quality: 'standard',
    });
    await recognizeScorecardPhotos({
      eventId: '11111111-1111-4111-8111-111111111111',
      holes: 18,
      attendees: [{ user_id: '22222222-2222-4222-8222-222222222222', name: '김민수' }],
      images,
      quality: 'standard',
    });
    expect(invoke).toHaveBeenCalledTimes(1);

    await recognizeScorecardPhotos({
      eventId: '11111111-1111-4111-8111-111111111111',
      holes: 18,
      attendees: [{ user_id: '22222222-2222-4222-8222-222222222222', name: '김민수' }],
      images: [{ ...images[0]!, quality: 'high' }],
      quality: 'high',
    });
    expect(invoke).toHaveBeenCalledTimes(2);
  });
});

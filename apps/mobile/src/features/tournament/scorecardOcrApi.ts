/**
 * scorecard-ocr Edge 호출 (CLU-182). 사진은 서버에 저장하지 않음.
 * 표준/고화질 축소(EXIF 제거). 축소본 SHA-256+옵션 세션 캐시로 재요청 시 쿼터 미소모.
 */
import { z } from 'zod';

import { blobSha256Hex, imageProcessor } from '../../lib/platform';
import type { ImageProcessOptions } from '../../lib/platform/types';
import { getSupabase } from '../../lib/supabase/client';

export type OcrQualityOption = 'standard' | 'high';

export const OCR_QUALITY_PRESETS: Record<
  OcrQualityOption,
  { maxLongSide: number; quality: number }
> = {
  standard: { maxLongSide: 2000, quality: 0.8 },
  high: { maxLongSide: 3200, quality: 0.9 },
};

/** @deprecated 표준 프리셋과 동일 */
export const OCR_MAX_LONG_SIDE = OCR_QUALITY_PRESETS.standard.maxLongSide;
/** @deprecated 표준 프리셋과 동일 */
export const OCR_JPEG_QUALITY = OCR_QUALITY_PRESETS.standard.quality;

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const HIGH_QUALITY_FLOOR = 0.5;
const QUALITY_STEP = 0.1;

/** 긴 변 ≤ maxLongSide, 가로·세로 비율 유지 */
export function computeOcrResizeSize(
  width: number,
  height: number,
  maxLongSide = OCR_QUALITY_PRESETS.standard.maxLongSide,
): { width: number; height: number } {
  if (width < 1 || height < 1) {
    return { width: Math.max(1, width), height: Math.max(1, height) };
  }
  const long = Math.max(width, height);
  if (long <= maxLongSide) return { width, height };
  const scale = maxLongSide / long;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

const ocrRowSchema = z.object({
  name: z.string(),
  holes: z.array(z.union([z.number().int(), z.null()])),
  out: z.number().int().nullable().optional(),
  in: z.number().int().nullable().optional(),
  total: z.number().int().nullable().optional(),
  confidence: z
    .object({
      name: z.number().optional(),
      total: z.number().optional(),
      holes: z.array(z.number()).optional(),
    })
    .optional(),
});

const responseSchema = z.object({
  rows: z.array(ocrRowSchema),
  remaining: z.number().optional(),
});

export type ScorecardOcrApiRow = z.infer<typeof ocrRowSchema>;

export type ScorecardOcrImage = {
  mime: 'image/jpeg';
  data_base64: string;
  sha256: string;
  quality: OcrQualityOption;
};

export type ScorecardOcrResult = {
  rows: ScorecardOcrApiRow[];
  remaining?: number;
};

export class ScorecardOcrError extends Error {
  constructor(
    readonly code: string,
    message?: string,
  ) {
    super(message ?? code);
    this.name = code;
  }
}

export type PrepareOcrImageDeps = {
  process: (input: Blob, options: ImageProcessOptions) => Promise<Blob | string>;
  sha256: (blob: Blob) => Promise<string>;
};

const defaultPrepareDeps: PrepareOcrImageDeps = {
  process: (input, options) => imageProcessor.process(input, options),
  sha256: blobSha256Hex,
};

/** 화면 세션: (축소본 SHA-256 + 옵션) → OCR 결과 */
const ocrResultCache = new Map<string, ScorecardOcrResult>();

export function __resetScorecardOcrCachesForTest(): void {
  ocrResultCache.clear();
}

export function ocrResultCacheKey(
  images: { sha256: string }[],
  quality: OcrQualityOption,
  mode: 'admin' | 'member' = 'admin',
): string {
  return `${mode}|${quality}|${[...images.map((i) => i.sha256)].sort().join('|')}`;
}

function mapInvokeError(payload: unknown, httpStatus?: number): never {
  const err = (payload as { error?: { code?: string; message_key?: string } } | null)?.error;
  const code = err?.code ?? (httpStatus === 401 ? 'UNAUTHORIZED' : 'OCR_FAILED');
  throw new ScorecardOcrError(code, err?.message_key);
}

function blobToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]!);
  return btoa(binary);
}

function nextLowerQuality(q: number): number {
  return Math.round((q - QUALITY_STEP) * 10) / 10;
}

/**
 * HEIC/PNG/JPEG → 옵션별 긴 변·JPEG 품질(캔버스 재인코딩으로 EXIF 제거).
 * 고화질: 8MB 초과 시 품질을 낮춰 재시도, 그래도 초과면 거부.
 * 표준: 1회만, 초과 시 거부.
 */
export async function prepareOcrImage(
  file: Blob,
  qualityOption: OcrQualityOption = 'standard',
  deps: PrepareOcrImageDeps = defaultPrepareDeps,
): Promise<ScorecardOcrImage> {
  const preset = OCR_QUALITY_PRESETS[qualityOption];
  let quality = preset.quality;
  const minQuality = qualityOption === 'high' ? HIGH_QUALITY_FLOOR : preset.quality;
  let out: Blob | null = null;

  while (quality >= minQuality - 1e-9) {
    let processed: Blob;
    try {
      const raw = await deps.process(file, {
        maxWidth: preset.maxLongSide,
        maxHeight: preset.maxLongSide,
        quality,
        mimeType: 'image/jpeg',
      });
      if (typeof raw === 'string') {
        throw new ScorecardOcrError('VALIDATION_FAILED', 'tournament.bulk.ocr.error.format');
      }
      processed = raw;
    } catch (e) {
      if (e instanceof ScorecardOcrError) throw e;
      throw new ScorecardOcrError('VALIDATION_FAILED', 'tournament.bulk.ocr.error.format');
    }

    if (processed.size <= MAX_IMAGE_BYTES) {
      out = processed;
      break;
    }
    if (qualityOption !== 'high') break;
    quality = nextLowerQuality(quality);
  }

  if (!out || out.size > MAX_IMAGE_BYTES) {
    throw new ScorecardOcrError('VALIDATION_FAILED', 'tournament.bulk.ocr.error.tooLarge');
  }

  const buf = await out.arrayBuffer();
  const bytes = new Uint8Array(buf);
  const sha256 = await deps.sha256(out);
  return {
    mime: 'image/jpeg',
    data_base64: blobToBase64(bytes),
    sha256,
    quality: qualityOption,
  };
}

/** @deprecated prepareOcrImage 사용 */
export async function fileToOcrImage(file: File): Promise<ScorecardOcrImage> {
  return prepareOcrImage(file, 'standard');
}

export async function recognizeScorecardPhotos(input: {
  eventId: string;
  holes: 9 | 18;
  holePars?: number[] | null;
  courseName?: string;
  attendees: { user_id: string; name: string }[];
  images: ScorecardOcrImage[];
  quality: OcrQualityOption;
  mode?: 'admin' | 'member';
}): Promise<ScorecardOcrResult> {
  const mode = input.mode ?? 'admin';
  const key = ocrResultCacheKey(input.images, input.quality, mode);
  const cached = ocrResultCache.get(key);
  if (cached) {
    return {
      rows: cached.rows.map((r) => ({ ...r, holes: [...r.holes] })),
      remaining: cached.remaining,
    };
  }

  const { data, error } = await getSupabase().functions.invoke('scorecard-ocr', {
    body: {
      event_id: input.eventId,
      mode,
      holes: input.holes,
      hole_pars: input.holePars ?? null,
      course_name: input.courseName,
      attendees: input.attendees,
      images: input.images.map(({ mime, data_base64 }) => ({ mime, data_base64 })),
    },
  });

  if (error) {
    const ctx = (error as { context?: Response }).context;
    if (ctx) {
      try {
        const payload = await ctx.json();
        mapInvokeError(payload, ctx.status);
      } catch {
        throw new ScorecardOcrError('OCR_FAILED');
      }
    }
    throw new ScorecardOcrError('OCR_FAILED', error.message);
  }

  if (data && typeof data === 'object' && 'error' in data) {
    mapInvokeError(data);
  }

  const parsed = responseSchema.parse(data);
  ocrResultCache.set(key, parsed);
  return parsed;
}

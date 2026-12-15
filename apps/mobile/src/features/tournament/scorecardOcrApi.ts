/**
 * scorecard-ocr Edge 호출 (CLU-182). 사진은 서버에 저장하지 않음.
 * 업로드 전 긴 변 2000px·JPEG 0.8·EXIF 제거. 축소본 SHA-256 세션 캐시로 재요청 시 쿼터 미소모.
 */
import { z } from 'zod';

import { blobSha256Hex, imageProcessor } from '../../lib/platform';
import type { ImageProcessOptions } from '../../lib/platform/types';
import { getSupabase } from '../../lib/supabase/client';

export const OCR_MAX_LONG_SIDE = 2000;
export const OCR_JPEG_QUALITY = 0.8;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

/** 긴 변 ≤ maxLongSide, 가로·세로 비율 유지 */
export function computeOcrResizeSize(
  width: number,
  height: number,
  maxLongSide = OCR_MAX_LONG_SIDE,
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

/** 화면 세션: 축소본 SHA-256 키 → OCR 결과 (Edge/쿼터 재호출 방지) */
const ocrResultCache = new Map<string, ScorecardOcrResult>();

export function __resetScorecardOcrCachesForTest(): void {
  ocrResultCache.clear();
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

function cacheKeyForImages(images: ScorecardOcrImage[]): string {
  return [...images.map((i) => i.sha256)].sort().join('|');
}

/**
 * HEIC/PNG/JPEG → 긴 변 max 2000 · JPEG quality 0.8 (캔버스 재인코딩으로 EXIF 제거).
 * 축소 후 8MB 초과 시 거부.
 */
export async function prepareOcrImage(
  file: Blob,
  deps: PrepareOcrImageDeps = defaultPrepareDeps,
): Promise<ScorecardOcrImage> {
  let out: Blob;
  try {
    const processed = await deps.process(file, {
      maxWidth: OCR_MAX_LONG_SIDE,
      maxHeight: OCR_MAX_LONG_SIDE,
      quality: OCR_JPEG_QUALITY,
      mimeType: 'image/jpeg',
    });
    if (typeof processed === 'string') {
      throw new ScorecardOcrError('VALIDATION_FAILED', 'tournament.bulk.ocr.error.format');
    }
    out = processed;
  } catch (e) {
    if (e instanceof ScorecardOcrError) throw e;
    throw new ScorecardOcrError('VALIDATION_FAILED', 'tournament.bulk.ocr.error.format');
  }

  if (out.size > MAX_IMAGE_BYTES) {
    throw new ScorecardOcrError('VALIDATION_FAILED', 'tournament.bulk.ocr.error.tooLarge');
  }

  const buf = await out.arrayBuffer();
  const bytes = new Uint8Array(buf);
  const sha256 = await deps.sha256(out);
  return {
    mime: 'image/jpeg',
    data_base64: blobToBase64(bytes),
    sha256,
  };
}

/** @deprecated prepareOcrImage 사용 */
export async function fileToOcrImage(file: File): Promise<ScorecardOcrImage> {
  return prepareOcrImage(file);
}

export async function recognizeScorecardPhotos(input: {
  eventId: string;
  holes: 9 | 18;
  holePars?: number[] | null;
  courseName?: string;
  attendees: { user_id: string; name: string }[];
  images: ScorecardOcrImage[];
}): Promise<ScorecardOcrResult> {
  const key = cacheKeyForImages(input.images);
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

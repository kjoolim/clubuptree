/**
 * scorecard-ocr Edge 호출 (CLU-182). 사진은 서버에 저장하지 않음.
 */
import { z } from 'zod';

import { getSupabase } from '../../lib/supabase/client';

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
  mime: 'image/jpeg' | 'image/png';
  data_base64: string;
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

function mapInvokeError(payload: unknown, httpStatus?: number): never {
  const err = (payload as { error?: { code?: string; message_key?: string } } | null)?.error;
  const code = err?.code ?? (httpStatus === 401 ? 'UNAUTHORIZED' : 'OCR_FAILED');
  throw new ScorecardOcrError(code, err?.message_key);
}

export async function fileToOcrImage(file: File): Promise<ScorecardOcrImage> {
  const mime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
  if (file.type === 'image/heic' || file.type === 'image/heif') {
    throw new ScorecardOcrError('HEIC_UNSUPPORTED', 'tournament.bulk.ocr.error.heic');
  }
  if (file.type && file.type !== 'image/jpeg' && file.type !== 'image/png' && file.type !== 'image/jpg') {
    throw new ScorecardOcrError('VALIDATION_FAILED', 'tournament.bulk.ocr.error.format');
  }
  if (file.size > 8 * 1024 * 1024) {
    throw new ScorecardOcrError('VALIDATION_FAILED', 'tournament.bulk.ocr.error.tooLarge');
  }
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]!);
  return { mime, data_base64: btoa(binary) };
}

export async function recognizeScorecardPhotos(input: {
  eventId: string;
  holes: 9 | 18;
  holePars?: number[] | null;
  courseName?: string;
  attendees: { user_id: string; name: string }[];
  images: ScorecardOcrImage[];
}): Promise<{ rows: ScorecardOcrApiRow[]; remaining?: number }> {
  const { data, error } = await getSupabase().functions.invoke('scorecard-ocr', {
    body: {
      event_id: input.eventId,
      holes: input.holes,
      hole_pars: input.holePars ?? null,
      course_name: input.courseName,
      attendees: input.attendees,
      images: input.images,
    },
  });

  if (error) {
    // functions.invoke puts body in error.context sometimes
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

  return responseSchema.parse(data);
}

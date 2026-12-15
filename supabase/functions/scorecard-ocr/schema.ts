import { z } from 'https://esm.sh/zod@3.24.1';

export const MAX_IMAGES = 3;
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png']);

export const attendeeSchema = z.object({
  user_id: z.string().uuid(),
  name: z.string().trim().min(1).max(40),
});

export const imageSchema = z.object({
  mime: z.enum(['image/jpeg', 'image/png']),
  data_base64: z.string().min(8).max(12_000_000),
});

export const requestSchema = z.object({
  event_id: z.string().uuid(),
  mode: z.enum(['admin', 'member']).default('admin'),
  holes: z.union([z.literal(9), z.literal(18)]),
  hole_pars: z.array(z.number().int().min(3).max(6)).nullable().optional(),
  course_name: z.string().trim().max(80).optional(),
  attendees: z.array(attendeeSchema).min(1).max(200),
  images: z.array(imageSchema).min(1).max(MAX_IMAGES),
});

export type ScorecardOcrRequest = z.infer<typeof requestSchema>;

const holeScoreSchema = z.union([z.number().int().min(1).max(15), z.null()]);

export const ocrRowSchema = z.object({
  name: z.string().trim().min(1).max(80),
  holes: z.array(holeScoreSchema).min(9).max(18),
  out: z.number().int().nullable().optional(),
  in: z.number().int().nullable().optional(),
  total: z.number().int().nullable().optional(),
  confidence: z
    .object({
      name: z.number().min(0).max(1).optional(),
      total: z.number().min(0).max(1).optional(),
      holes: z.array(z.number().min(0).max(1)).optional(),
    })
    .optional(),
});

export const ocrResponseSchema = z.object({
  rows: z.array(ocrRowSchema).max(200),
});

export type OcrResponse = z.infer<typeof ocrResponseSchema>;

export function decodeBase64Image(dataBase64: string): Uint8Array {
  const cleaned = dataBase64.replace(/^data:[^;]+;base64,/, '');
  const bin = atob(cleaned);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function normalizeName(name: string): string {
  return name.replace(/\s+/g, '').toLowerCase();
}

/** 회원 모드: 허용 이름(같은 조)에 매칭되는 줄만 남김 */
export function filterRowsToAllowedNames(
  rows: OcrResponse['rows'],
  allowedNames: string[],
): OcrResponse['rows'] {
  const keys = new Set(allowedNames.map(normalizeName).filter((x) => x.length > 0));
  if (!keys.size) return [];
  return rows.filter((r) => keys.has(normalizeName(r.name)));
}

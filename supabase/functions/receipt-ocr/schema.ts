import { z } from 'https://esm.sh/zod@3.24.1';

export const MAX_IMAGES = 3;
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png']);
export const DAILY_LIMIT = 20;

export const imageSchema = z.object({
  mime: z.enum(['image/jpeg', 'image/png']),
  data_base64: z.string().min(8).max(12_000_000),
});

export const requestSchema = z.object({
  item_id: z.string().uuid(),
  club_id: z.string().uuid(),
  images: z.array(imageSchema).min(1).max(MAX_IMAGES),
});

export type ReceiptOcrRequest = z.infer<typeof requestSchema>;

export const receiptItemSchema = z.object({
  name: z.string().trim().min(1).max(80),
  qty: z.number().int().min(1).nullable().optional(),
  amount: z.number().int().nullable().optional(),
});

export const receiptOcrResponseSchema = z.object({
  store_name: z.string().trim().max(80).nullable(),
  date: z.string().trim().max(32).nullable(),
  total: z.number().int().min(0).nullable(),
  currency: z.string().trim().max(8).optional().default('KRW'),
  items: z.array(receiptItemSchema).max(100).default([]),
  confidence: z
    .object({
      store_name: z.number().min(0).max(1).optional(),
      date: z.number().min(0).max(1).optional(),
      total: z.number().min(0).max(1).optional(),
    })
    .optional(),
  needs_review: z.boolean().optional().default(false),
});

export type ReceiptOcrResponse = z.infer<typeof receiptOcrResponseSchema>;

export function decodeBase64Image(dataBase64: string): Uint8Array {
  const cleaned = dataBase64.replace(/^data:[^;]+;base64,/, '');
  const bin = atob(cleaned);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * receipt-ocr Edge 호출 + 영수증 첨부 (CLU-186 PR5).
 * EXIF 제거·용량 집계는 media prepare/upload 경로를 쓴다.
 */
import { z } from 'zod';

import { blobSha256Hex, imageProcessor } from '../../lib/platform';
import type { PickedImage } from '../../lib/platform';
import { getSupabase } from '../../lib/supabase/client';
import { createAlbum, listAlbums } from '../media/api';
import { prepareImages, uploadPreparedBatch } from '../media/upload';

const receiptItemSchema = z.object({
  name: z.string(),
  qty: z.number().int().nullable().optional(),
  amount: z.number().int().nullable().optional(),
});

const receiptOcrResultSchema = z.object({
  store_name: z.string().nullable(),
  date: z.string().nullable(),
  total: z.number().int().nullable(),
  currency: z.string().optional().default('KRW'),
  items: z.array(receiptItemSchema).default([]),
  confidence: z
    .object({
      store_name: z.number().optional(),
      date: z.number().optional(),
      total: z.number().optional(),
    })
    .optional(),
  needs_review: z.boolean().optional().default(false),
  remaining: z.number().int().optional(),
});

export type ReceiptOcrResult = z.infer<typeof receiptOcrResultSchema>;

export class ReceiptOcrError extends Error {
  constructor(
    readonly code: string,
    message?: string,
  ) {
    super(message ?? code);
    this.name = code;
  }
}

function mapInvokeError(payload: unknown, status?: number): never {
  const err = (payload as { error?: { code?: string } } | null)?.error;
  const code = err?.code ?? (status === 429 ? 'RATE_LIMITED' : 'OCR_FAILED');
  throw new ReceiptOcrError(code);
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]!);
  return btoa(s);
}

/** OCR용 축소(EXIF 제거). 표준 긴 변 2000 / 고화질 3200 */
export async function prepareReceiptOcrImage(
  file: Blob,
  quality: 'standard' | 'high' = 'standard',
): Promise<{ mime: 'image/jpeg'; data_base64: string }> {
  const max = quality === 'high' ? 3200 : 2000;
  const q = quality === 'high' ? 0.9 : 0.8;
  const out = (await imageProcessor.process(file, {
    maxWidth: max,
    maxHeight: max,
    quality: q,
  })) as Blob;
  const bytes = new Uint8Array(await out.arrayBuffer());
  if (bytes.byteLength > 8 * 1024 * 1024) {
    throw new ReceiptOcrError('VALIDATION_FAILED');
  }
  return { mime: 'image/jpeg', data_base64: await blobToBase64(out) };
}

export async function recognizeReceipt(input: {
  itemId: string;
  clubId: string;
  images: { mime: 'image/jpeg' | 'image/png'; data_base64: string }[];
}): Promise<ReceiptOcrResult> {
  const { data, error } = await getSupabase().functions.invoke('receipt-ocr', {
    body: {
      item_id: input.itemId,
      club_id: input.clubId,
      images: input.images,
    },
  });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    if (ctx) {
      try {
        mapInvokeError(await ctx.json(), ctx.status);
      } catch (e) {
        if (e instanceof ReceiptOcrError) throw e;
        throw new ReceiptOcrError('OCR_FAILED');
      }
    }
    throw new ReceiptOcrError('OCR_FAILED', error.message);
  }
  if (data && typeof data === 'object' && 'error' in data) {
    mapInvokeError(data);
  }
  return receiptOcrResultSchema.parse(data);
}

const receiptRowSchema = z.object({
  id: z.string().uuid(),
  media_id: z.string().uuid(),
  uploaded_by: z.string().uuid(),
  ocr_json: z.unknown().nullable().optional(),
  created_at: z.string(),
});

export type EventItemReceipt = z.infer<typeof receiptRowSchema>;

export async function listEventItemReceipts(itemId: string): Promise<EventItemReceipt[]> {
  const { data, error } = await getSupabase().rpc('list_event_item_receipts', {
    p_item_id: itemId,
  });
  if (error) throw error;
  return z.array(receiptRowSchema).parse(data ?? []);
}

export async function attachEventItemReceipt(
  itemId: string,
  mediaId: string,
  ocrJson?: unknown,
): Promise<string> {
  const { data, error } = await getSupabase().rpc('attach_event_item_receipt', {
    p_item_id: itemId,
    p_media_id: mediaId,
    p_ocr_json: ocrJson ?? null,
  });
  if (error) throw error;
  return z.string().uuid().parse(data);
}

export async function ensureReceiptAlbum(input: {
  clubId: string;
  eventId: string;
  userId: string;
  title: string;
}): Promise<string> {
  const albums = await listAlbums(input.clubId);
  const existing = albums.find((a) => a.event_id === input.eventId && a.title === input.title);
  if (existing) return existing.id;
  const created = await createAlbum({
    clubId: input.clubId,
    title: input.title,
    eventId: input.eventId,
    visibility: 'members',
    createdBy: input.userId,
  });
  return created.id;
}

export async function uploadReceiptProofs(input: {
  clubId: string;
  albumId: string;
  picked: PickedImage[];
}): Promise<string[]> {
  const prepared = await prepareImages(input.picked);
  const result = await uploadPreparedBatch({
    clubId: input.clubId,
    albumId: input.albumId,
    files: prepared,
  });
  if (result.ready.length === 0) throw new ReceiptOcrError('UPLOAD_FAILED');
  return result.ready;
}

export async function hashReceiptBlob(blob: Blob): Promise<string> {
  return blobSha256Hex(blob);
}

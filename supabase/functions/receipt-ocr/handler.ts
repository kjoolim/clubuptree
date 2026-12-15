// CLU-186: 영수증 OCR. 수금자·운영진만. 사진은 클라이언트가 media로 증빙 저장.
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

import { gateBrowserPost, jsonResponse } from '../_shared/cors.ts';
import {
  extractWithOptionalFallback,
  resolveProvider,
  type OcrProvider,
} from './provider.ts';
import {
  ALLOWED_MIMES,
  DAILY_LIMIT,
  MAX_IMAGE_BYTES,
  decodeBase64Image,
  receiptOcrResponseSchema,
  requestSchema,
  type ReceiptOcrResponse,
} from './schema.ts';

const OCR_TIMEOUT_MS = 45_000;

export type ReceiptOcrDeps = {
  getUserId: (authorization: string | null) => Promise<string | null>;
  getItemClubId: (itemId: string) => Promise<string | null>;
  canRunReceiptOcr: (
    userId: string,
    clubId: string,
    itemId: string,
    authorization: string,
  ) => Promise<boolean>;
  consumeQuota: (
    clubId: string,
    itemId: string,
    authorization: string,
  ) => Promise<{ ok: true; remaining: number } | { ok: false; code: string }>;
  provider: OcrProvider;
  primaryModel: string;
  fallbackModel?: string;
  logCalls?: (calls: number) => void;
};

function apiError(status: number, code: string, messageKey: string, details?: unknown) {
  return jsonResponse(status, {
    error: { code, message_key: messageKey, details: details ?? null },
  });
}

export function buildReceiptOcrPrompt(): string {
  return [
    'Extract restaurant/cafe receipt fields from the photo(s).',
    'Return JSON only:',
    '{"store_name":string|null,"date":string|null,"total":int|null,"currency":"KRW",',
    '"items":[{"name":string,"qty":int|null,"amount":int|null}],',
    '"confidence":{"store_name":0-1,"date":0-1,"total":0-1},"needs_review":boolean}',
    'Amounts are Korean won integers without commas. Use null when unreadable.',
  ].join('\n');
}

export async function handler(
  req: Request,
  deps?: ReceiptOcrDeps,
): Promise<Response> {
  const gated = gateBrowserPost(req);
  if (gated) return gated;

  try {
    const resolved = deps ?? defaultDeps();
    const authHeader = req.headers.get('Authorization');
    const userId = await resolved.getUserId(authHeader);
    if (!userId || !authHeader) {
      return apiError(401, 'UNAUTHORIZED', 'settlement.receipt.error.forbidden');
    }

    let bodyJson: unknown;
    try {
      bodyJson = await req.json();
    } catch {
      return apiError(400, 'VALIDATION_FAILED', 'settlement.receipt.error.validation');
    }

    const parsed = requestSchema.safeParse(bodyJson);
    if (!parsed.success) {
      return apiError(400, 'VALIDATION_FAILED', 'settlement.receipt.error.validation');
    }
    const body = parsed.data;

    const itemClubId = await resolved.getItemClubId(body.item_id);
    if (!itemClubId || itemClubId !== body.club_id) {
      return apiError(404, 'NOT_FOUND', 'settlement.receipt.error.notFound');
    }

    if (!(await resolved.canRunReceiptOcr(userId, body.club_id, body.item_id, authHeader))) {
      return apiError(403, 'FORBIDDEN', 'settlement.receipt.error.forbidden');
    }

    const images: { mime: 'image/jpeg' | 'image/png'; bytes: Uint8Array }[] = [];
    for (const img of body.images) {
      if (!ALLOWED_MIMES.has(img.mime)) {
        return apiError(400, 'VALIDATION_FAILED', 'settlement.receipt.error.format');
      }
      let bytes: Uint8Array;
      try {
        bytes = decodeBase64Image(img.data_base64);
      } catch {
        return apiError(400, 'VALIDATION_FAILED', 'settlement.receipt.error.format');
      }
      if (bytes.byteLength === 0 || bytes.byteLength > MAX_IMAGE_BYTES) {
        return apiError(400, 'VALIDATION_FAILED', 'settlement.receipt.error.tooLarge');
      }
      images.push({ mime: img.mime, bytes });
    }

    const quota = await resolved.consumeQuota(body.club_id, body.item_id, authHeader);
    if (!quota.ok) {
      if (quota.code === 'RATE_LIMITED') {
        return apiError(429, 'RATE_LIMITED', 'settlement.receipt.error.rateLimited');
      }
      return apiError(403, 'FORBIDDEN', 'settlement.receipt.error.forbidden');
    }

    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), OCR_TIMEOUT_MS);
    let result: ReceiptOcrResponse;
    try {
      result = await extractWithOptionalFallback({
        provider: resolved.provider,
        primaryModel: resolved.primaryModel,
        fallbackModel: resolved.fallbackModel,
        images,
        prompt: buildReceiptOcrPrompt(),
        signal: ac.signal,
        logCalls: resolved.logCalls,
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : '';
      if (msg === 'OCR_NOT_CONFIGURED') {
        return apiError(503, 'OCR_NOT_CONFIGURED', 'settlement.receipt.error.notConfigured');
      }
      if (ac.signal.aborted || /abort/i.test(msg)) {
        return apiError(504, 'TIMEOUT', 'settlement.receipt.error.timeout');
      }
      return apiError(502, 'OCR_FAILED', 'settlement.receipt.error.failed');
    } finally {
      clearTimeout(timer);
    }

    const checked = receiptOcrResponseSchema.safeParse(result);
    if (!checked.success) {
      return apiError(502, 'OCR_SCHEMA_INVALID', 'settlement.receipt.error.failed');
    }

    return jsonResponse(200, {
      ...checked.data,
      remaining: quota.remaining,
    });
  } catch {
    return apiError(500, 'INTERNAL', 'settlement.receipt.error.failed');
  }
}

function defaultDeps(): ReceiptOcrDeps {
  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

  const admin = (): SupabaseClient => createClient(supabaseUrl, serviceKey);

  return {
    async getUserId(authorization) {
      if (!authorization) return null;
      const userClient = createClient(supabaseUrl, anonKey, {
        global: { headers: { Authorization: authorization } },
      });
      const { data, error } = await userClient.auth.getUser();
      if (error || !data.user) return null;
      return data.user.id;
    },
    async getItemClubId(itemId) {
      const { data } = await admin()
        .from('event_items')
        .select('event_id, events!inner(club_id)')
        .eq('id', itemId)
        .maybeSingle();
      const club = (data as { events?: { club_id?: string } } | null)?.events?.club_id;
      return club ?? null;
    },
    async canRunReceiptOcr(userId, clubId, itemId, _authorization) {
      // is_settlement_collector와 동일: 운영진 OR payer(수금자).
      // 서비스 롤에서 is_club_admin(auth.uid) 대신 club_members.role로 판정.
      void _authorization;
      const { data: mem } = await admin()
        .from('club_members')
        .select('role')
        .eq('club_id', clubId)
        .eq('user_id', userId)
        .eq('status', 'active')
        .maybeSingle();
      if (mem && (mem.role === 'owner' || mem.role === 'admin')) return true;

      const { data: settle } = await admin()
        .from('event_item_settlements')
        .select('payer_user_id')
        .eq('item_id', itemId)
        .maybeSingle();
      return Boolean(settle?.payer_user_id && settle.payer_user_id === userId);
    },
    async consumeQuota(clubId, itemId, authorization) {
      const userClient = createClient(supabaseUrl, anonKey, {
        global: { headers: { Authorization: authorization } },
      });
      const { data, error } = await userClient.rpc('consume_receipt_ocr_quota', {
        p_club_id: clubId,
        p_item_id: itemId,
        p_limit: DAILY_LIMIT,
      });
      if (error) {
        const msg = error.message ?? '';
        if (msg.includes('RATE_LIMITED')) return { ok: false, code: 'RATE_LIMITED' };
        return { ok: false, code: 'FORBIDDEN' };
      }
      return { ok: true, remaining: Number(data ?? 0) };
    },
    ...(() => {
      const setup = resolveProvider(Deno.env);
      return {
        provider: setup.provider,
        primaryModel: setup.primaryModel,
        fallbackModel: setup.fallbackModel,
      };
    })(),
  };
}

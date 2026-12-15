// CLU-182/183: 스코어카드 사진 인식. admin·member 모드. 사진은 저장하지 않음.
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

import { gateBrowserPost, jsonResponse } from '../_shared/cors.ts';
import {
  extractWithOptionalFallback,
  resolveProvider,
  type OcrProvider,
} from './provider.ts';
import {
  ALLOWED_MIMES,
  MAX_IMAGE_BYTES,
  decodeBase64Image,
  filterRowsToAllowedNames,
  ocrResponseSchema,
  requestSchema,
  type OcrResponse,
} from './schema.ts';

const OCR_TIMEOUT_MS = 45_000;
const ADMIN_DAILY_LIMIT = 20;
const MEMBER_DAILY_LIMIT = 3;

export type MemberGroupAttendee = { user_id: string; name: string };

export type ScorecardOcrDeps = {
  getUserId: (authorization: string | null) => Promise<string | null>;
  getEventClubId: (eventId: string) => Promise<string | null>;
  isClubAdmin: (userId: string, clubId: string) => Promise<boolean>;
  resolveMemberGroup: (
    eventId: string,
    authorization: string,
  ) => Promise<
    | { ok: true; clubId: string; attendees: MemberGroupAttendee[] }
    | { ok: false; code: string }
  >;
  consumeAdminQuota: (
    clubId: string,
    authorization: string,
  ) => Promise<{ ok: true; remaining: number } | { ok: false; code: string }>;
  consumeMemberQuota: (
    clubId: string,
    eventId: string,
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

export function buildOcrPrompt(input: {
  holes: 9 | 18;
  holePars?: number[] | null;
  courseName?: string;
  attendees: { name: string }[];
}): string {
  const names = input.attendees.map((a) => a.name).join(', ');
  const pars =
    input.holePars && input.holePars.length === input.holes
      ? input.holePars.join(',')
      : 'unknown';
  return [
    'Extract golf scorecard rows from the photo(s).',
    `Holes: ${input.holes}. Hole pars: ${pars}. Course: ${input.courseName ?? 'unknown'}.`,
    `Attendee names (match closely): ${names}.`,
    'Return JSON only: {"rows":[{"name":string,"holes":[(int|null) x holes],"out":int|null,"in":int|null,"total":int|null,"confidence":{"name":0-1,"total":0-1,"holes":[0-1...]}}]}',
    'Use null for unreadable hole cells. Prefer attendees list for names. Do not invent players not on the card.',
  ].join('\n');
}

export async function handler(
  req: Request,
  deps?: ScorecardOcrDeps,
): Promise<Response> {
  const gated = gateBrowserPost(req);
  if (gated) return gated;

  try {
    const resolved = deps ?? defaultDeps();
    const authHeader = req.headers.get('Authorization');
    const userId = await resolved.getUserId(authHeader);
    if (!userId || !authHeader) {
      return apiError(401, 'UNAUTHORIZED', 'tournament.bulk.error.forbidden');
    }

    let bodyJson: unknown;
    try {
      bodyJson = await req.json();
    } catch {
      return apiError(400, 'VALIDATION_FAILED', 'tournament.bulk.ocr.error.validation');
    }

    const parsed = requestSchema.safeParse(bodyJson);
    if (!parsed.success) {
      return apiError(400, 'VALIDATION_FAILED', 'tournament.bulk.ocr.error.validation');
    }
    const body = parsed.data;
    const mode = body.mode ?? 'admin';

    if (body.hole_pars != null && body.hole_pars.length !== body.holes) {
      return apiError(400, 'VALIDATION_FAILED', 'tournament.bulk.ocr.error.validation');
    }

    const clubId = await resolved.getEventClubId(body.event_id);
    if (!clubId) {
      return apiError(404, 'NOT_FOUND', 'tournament.bulk.error.load');
    }

    let promptAttendees = body.attendees;
    let filterNames: string[] | null = null;

    if (mode === 'admin') {
      if (!(await resolved.isClubAdmin(userId, clubId))) {
        return apiError(403, 'FORBIDDEN', 'tournament.bulk.error.forbidden');
      }
    } else {
      const group = await resolved.resolveMemberGroup(body.event_id, authHeader);
      if (!group.ok) {
        return apiError(403, 'FORBIDDEN', 'tournament.bulk.error.forbidden');
      }
      if (group.clubId !== clubId) {
        return apiError(403, 'FORBIDDEN', 'tournament.bulk.error.forbidden');
      }
      promptAttendees = group.attendees;
      filterNames = group.attendees.map((a) => a.name);
      if (!promptAttendees.length) {
        return apiError(403, 'FORBIDDEN', 'tournament.bulk.error.forbidden');
      }
    }

    const images: { mime: 'image/jpeg' | 'image/png'; bytes: Uint8Array }[] = [];
    for (const img of body.images) {
      if (!ALLOWED_MIMES.has(img.mime)) {
        return apiError(400, 'VALIDATION_FAILED', 'tournament.bulk.ocr.error.format');
      }
      let bytes: Uint8Array;
      try {
        bytes = decodeBase64Image(img.data_base64);
      } catch {
        return apiError(400, 'VALIDATION_FAILED', 'tournament.bulk.ocr.error.format');
      }
      if (bytes.byteLength === 0 || bytes.byteLength > MAX_IMAGE_BYTES) {
        return apiError(400, 'VALIDATION_FAILED', 'tournament.bulk.ocr.error.tooLarge');
      }
      images.push({ mime: img.mime, bytes });
    }

    const quota =
      mode === 'admin'
        ? await resolved.consumeAdminQuota(clubId, authHeader)
        : await resolved.consumeMemberQuota(clubId, body.event_id, authHeader);
    if (!quota.ok) {
      if (quota.code === 'RATE_LIMITED') {
        return apiError(429, 'RATE_LIMITED', 'tournament.bulk.ocr.error.rateLimited');
      }
      return apiError(403, 'FORBIDDEN', 'tournament.bulk.error.forbidden');
    }

    const prompt = buildOcrPrompt({
      holes: body.holes,
      holePars: body.hole_pars,
      courseName: body.course_name,
      attendees: promptAttendees,
    });

    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), OCR_TIMEOUT_MS);
    let result: OcrResponse;
    try {
      result = await extractWithOptionalFallback({
        provider: resolved.provider,
        primaryModel: resolved.primaryModel,
        fallbackModel: resolved.fallbackModel,
        images,
        prompt,
        signal: ac.signal,
        logCalls: resolved.logCalls,
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : '';
      if (msg === 'OCR_NOT_CONFIGURED') {
        return apiError(503, 'OCR_NOT_CONFIGURED', 'tournament.bulk.ocr.error.notConfigured');
      }
      if (ac.signal.aborted || /abort/i.test(msg)) {
        return apiError(504, 'TIMEOUT', 'tournament.bulk.ocr.error.timeout');
      }
      return apiError(502, 'OCR_FAILED', 'tournament.bulk.ocr.error.failed');
    } finally {
      clearTimeout(timer);
    }

    const checked = ocrResponseSchema.safeParse(result);
    if (!checked.success) {
      return apiError(502, 'OCR_SCHEMA_INVALID', 'tournament.bulk.ocr.error.failed');
    }

    let rows = checked.data.rows.map((r) => {
      const holes = r.holes.slice(0, body.holes);
      while (holes.length < body.holes) holes.push(null);
      return { ...r, holes };
    });
    if (filterNames) {
      rows = filterRowsToAllowedNames(rows, filterNames);
    }

    return jsonResponse(200, {
      rows,
      remaining: quota.remaining,
    });
  } catch {
    return apiError(500, 'INTERNAL', 'tournament.bulk.ocr.error.failed');
  }
}

function defaultDeps(): ScorecardOcrDeps {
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
    async getEventClubId(eventId) {
      const { data } = await admin().from('events').select('club_id').eq('id', eventId).maybeSingle();
      return (data?.club_id as string | undefined) ?? null;
    },
    async isClubAdmin(userId, clubId) {
      const { data } = await admin()
        .from('club_members')
        .select('role')
        .eq('club_id', clubId)
        .eq('user_id', userId)
        .eq('status', 'active')
        .maybeSingle();
      return !!data && (data.role === 'owner' || data.role === 'admin');
    },
    async resolveMemberGroup(eventId, authorization) {
      const userClient = createClient(supabaseUrl, anonKey, {
        global: { headers: { Authorization: authorization } },
      });
      const { data, error } = await userClient.rpc('list_member_ocr_group', {
        p_event_id: eventId,
      });
      if (error) {
        const msg = error.message ?? '';
        if (msg.includes('FORBIDDEN')) return { ok: false, code: 'FORBIDDEN' };
        if (msg.includes('NOT_FOUND')) return { ok: false, code: 'NOT_FOUND' };
        return { ok: false, code: 'FORBIDDEN' };
      }
      const clubId = (data as { club_id?: string } | null)?.club_id;
      const attendees = ((data as { attendees?: MemberGroupAttendee[] } | null)?.attendees ??
        []) as MemberGroupAttendee[];
      if (!clubId) return { ok: false, code: 'FORBIDDEN' };
      return { ok: true, clubId, attendees };
    },
    async consumeAdminQuota(clubId, authorization) {
      const userClient = createClient(supabaseUrl, anonKey, {
        global: { headers: { Authorization: authorization } },
      });
      const { data, error } = await userClient.rpc('consume_scorecard_ocr_quota', {
        p_club_id: clubId,
        p_limit: ADMIN_DAILY_LIMIT,
      });
      if (error) {
        const msg = error.message ?? '';
        if (msg.includes('RATE_LIMITED')) return { ok: false, code: 'RATE_LIMITED' };
        return { ok: false, code: 'FORBIDDEN' };
      }
      return { ok: true, remaining: Number(data ?? 0) };
    },
    async consumeMemberQuota(clubId, eventId, authorization) {
      const userClient = createClient(supabaseUrl, anonKey, {
        global: { headers: { Authorization: authorization } },
      });
      const { data, error } = await userClient.rpc('consume_member_scorecard_ocr_quota', {
        p_club_id: clubId,
        p_event_id: eventId,
        p_limit: MEMBER_DAILY_LIMIT,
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

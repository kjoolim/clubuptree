// T-090 Edge: account-export — 내 데이터 JSON + 서명 URL 1시간 (NFR-04, 05_API)
// 사진 원본 제외. 하루 3회는 build_account_export RPC가 RATE_LIMITED.

export type ExportDeps = {
  getCaller: (authorization: string | null) => Promise<string | null>;
  buildExport: (userId: string) => Promise<unknown>;
  /** 스토리지에 올리고 서명 URL 반환. 스토리지 없으면 null → JSON 인라인 */
  putSignedDownload: (
    userId: string,
    payload: unknown,
  ) => Promise<{ url: string; expires_at: string } | null>;
};

export const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function fail(status: number, code: string, messageKey: string): Response {
  return json(status, { error: { code, message_key: messageKey } });
}

function mapRpcError(message: string): Response | null {
  if (message.includes('RATE_LIMITED')) {
    return fail(429, 'RATE_LIMITED', 'account.export.rateLimited');
  }
  if (message.includes('UNAUTHENTICATED')) {
    return fail(401, 'UNAUTHENTICATED', 'errors.unauthenticated');
  }
  if (message.includes('FORBIDDEN')) {
    return fail(403, 'FORBIDDEN', 'errors.forbidden');
  }
  return null;
}

export function createHandler(deps: ExportDeps) {
  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders });
    if (req.method !== 'POST') return fail(405, 'METHOD_NOT_ALLOWED', 'errors.generic');

    const userId = await deps.getCaller(req.headers.get('Authorization')).catch(() => null);
    if (!userId) return fail(401, 'UNAUTHENTICATED', 'errors.unauthenticated');

    let payload: unknown;
    try {
      payload = await deps.buildExport(userId);
    } catch (e) {
      const msg = e instanceof Error ? e.message : '';
      const mapped = mapRpcError(msg);
      if (mapped) return mapped;
      return fail(500, 'INTERNAL', 'errors.generic');
    }

    try {
      const signed = await deps.putSignedDownload(userId, payload);
      if (signed) {
        return json(200, { url: signed.url, expires_at: signed.expires_at });
      }
      // 스토리지 미구성(로컬/파일럿): JSON 본문으로 전달
      return json(200, { data: payload, url: null, expires_at: null });
    } catch {
      return fail(500, 'INTERNAL', 'errors.generic');
    }
  };
}

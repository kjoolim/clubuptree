// T-010d Edge: account-cleanup — '이미 가입된 이메일'(SCR-012b)에서 방금 생긴 빈 계정만 삭제 (FR-A34, 05_API §2.0)
// 판정은 DB account_cleanup_check(service role 전용)가 한다: 같은 이메일의 다른 계정이 있고,
// 이 계정에 클럽·기록·명부 연결이 하나도 없을 때만 'ok'.

export type CleanupCheck = 'ok' | 'no_conflict' | 'not_empty';

export type AccountCleanupDeps = {
  /** Authorization 헤더의 사용자 세션 → user id */
  getCaller: (authorization: string | null) => Promise<string | null>;
  check: (userId: string) => Promise<CleanupCheck>;
  deleteUser: (userId: string) => Promise<void>;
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

export function createHandler(deps: AccountCleanupDeps) {
  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders });
    if (req.method !== 'POST') return fail(405, 'METHOD_NOT_ALLOWED', 'accountLink.errors.failed');

    const userId = await deps.getCaller(req.headers.get('Authorization')).catch(() => null);
    if (!userId) return fail(401, 'UNAUTHENTICATED', 'accountLink.errors.failed');

    let result: CleanupCheck;
    try {
      result = await deps.check(userId);
    } catch {
      return fail(500, 'INTERNAL', 'accountLink.errors.failed');
    }
    if (result === 'no_conflict') return fail(403, 'FORBIDDEN', 'accountLink.errors.failed');
    if (result === 'not_empty') {
      return fail(409, 'ACCOUNT_NOT_EMPTY', 'accountLink.errors.notEmpty');
    }

    try {
      await deps.deleteUser(userId);
    } catch {
      return fail(500, 'INTERNAL', 'accountLink.errors.failed');
    }
    return json(200, { deleted: true });
  };
}

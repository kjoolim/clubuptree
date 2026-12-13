// T-090 Edge: account-delete-worker — 유예 지난 계정 익명화 마무리 + auth 삭제 (NFR-04, 05_API)
// cron(매일) → invoke_account_delete_worker → 이 함수. 멱등·실패 시 다음날 재시도.

export type DueRow = { user_id: string; scheduled_at: string; attempt_count: number };

export type WorkerDeps = {
  listDue: (nowIso: string | null) => Promise<DueRow[]>;
  finalize: (userId: string, nowIso: string | null) => Promise<void>;
  deleteAuthUser: (userId: string) => Promise<void>;
  markCompleted: (userId: string, nowIso: string | null, error: string | null) => Promise<void>;
  /** 주입 시각(ISO). 없으면 서버 now */
  nowIso?: string | null;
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

export function createHandler(deps: WorkerDeps) {
  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders });
    if (req.method !== 'POST') {
      return json(405, { error: { code: 'METHOD_NOT_ALLOWED', message_key: 'errors.generic' } });
    }

    const nowIso = deps.nowIso ?? null;
    let due: DueRow[];
    try {
      due = await deps.listDue(nowIso);
    } catch {
      return json(500, { error: { code: 'INTERNAL', message_key: 'errors.generic' } });
    }

    let completed = 0;
    let failed = 0;

    for (const row of due) {
      try {
        await deps.finalize(row.user_id, nowIso);
        await deps.deleteAuthUser(row.user_id);
        await deps.markCompleted(row.user_id, nowIso, null);
        completed += 1;
      } catch (e) {
        failed += 1;
        const msg = e instanceof Error ? e.message : 'unknown';
        try {
          await deps.markCompleted(row.user_id, nowIso, msg);
        } catch {
          // 다음 날 재시도
        }
      }
    }

    return json(200, { processed: due.length, completed, failed });
  };
}

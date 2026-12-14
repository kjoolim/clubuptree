// T-073 Edge: storage-reconcile — 30일 휴지통 R2 삭제 + DB 대사 (05 §3.11, FR-G10)
import { corsHeaders, corsPreflightResponse, jsonResponse } from '../_shared/cors.ts';

export type PurgeCandidate = {
  media_id: string;
  club_id: string;
  key_prefix: string;
  deleted_at: string;
};

export type ReconcileDeps = {
  listPurgeable: (nowIso: string | null) => Promise<PurgeCandidate[]>;
  listObjectKeys: (prefix: string) => Promise<string[]>;
  deleteObject: (key: string) => Promise<void>;
  purgeHard: (ids: string[]) => Promise<number>;
  reconcileDb: (nowIso: string | null) => Promise<{ clubs: number; alerts_enqueued: number }>;
  nowIso?: string | null;
};

export { corsHeaders };

function json(status: number, body: unknown): Response {
  return jsonResponse(status, body);
}

export function createHandler(deps: ReconcileDeps) {
  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') return corsPreflightResponse();
    if (req.method !== 'POST') {
      return json(405, { error: { code: 'METHOD_NOT_ALLOWED', message_key: 'errors.generic' } });
    }

    const nowIso = deps.nowIso ?? null;
    let candidates: PurgeCandidate[];
    try {
      candidates = await deps.listPurgeable(nowIso);
    } catch {
      return json(500, { error: { code: 'INTERNAL', message_key: 'errors.generic' } });
    }

    let purged = 0;
    let objectDeletes = 0;
    const batchIds: string[] = [];

    for (const c of candidates) {
      try {
        const keys = await deps.listObjectKeys(c.key_prefix);
        for (const key of keys) {
          await deps.deleteObject(key);
          objectDeletes += 1;
        }
        batchIds.push(c.media_id);
      } catch {
        // 개별 실패는 다음날 재시도
      }
    }

    if (batchIds.length > 0) {
      try {
        purged = await deps.purgeHard(batchIds);
      } catch {
        return json(500, { error: { code: 'INTERNAL', message_key: 'errors.generic' } });
      }
    }

    let reconcile: { clubs: number; alerts_enqueued: number };
    try {
      reconcile = await deps.reconcileDb(nowIso);
    } catch {
      return json(500, { error: { code: 'INTERNAL', message_key: 'errors.generic' } });
    }

    return json(200, {
      purge_candidates: candidates.length,
      purged,
      object_deletes: objectDeletes,
      reconcile,
    });
  };
}

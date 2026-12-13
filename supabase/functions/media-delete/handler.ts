// T-071: media-delete — 업로더/운영진 소프트 삭제 + 사용량 즉시 차감 (05 §3.4, FR-G01)
import { z } from 'https://esm.sh/zod@3.24.1';

import { corsPreflightResponse } from '../_shared/cors.ts';
import { apiError, apiOk } from '../_shared/media/errors.ts';
import type { MediaRow, QuotaView, StorageSnapshot } from '../_shared/media/types.ts';

const bodySchema = z.object({
  media_ids: z.array(z.string().uuid()).min(1).max(100),
});

export type MediaDeleteDeps = {
  getCaller: (authorization: string | null) => Promise<string | null>;
  isClubAdmin: (userId: string, clubId: string) => Promise<boolean>;
  getMediaByIds: (ids: string[]) => Promise<MediaRow[]>;
  softDeleteMedia: (ids: string[], deletedAt: string) => Promise<void>;
  deductUsage: (input: {
    clubId: string;
    bytes: number;
    files: number;
  }) => Promise<StorageSnapshot>;
  nowMs: () => number;
};

export function createHandler(deps: MediaDeleteDeps) {
  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') return corsPreflightResponse();
    if (req.method !== 'POST') return apiError('METHOD_NOT_ALLOWED');

    const userId = await deps.getCaller(req.headers.get('Authorization')).catch(() => null);
    if (!userId) return apiError('UNAUTHENTICATED');

    let body: z.infer<typeof bodySchema>;
    try {
      body = bodySchema.parse(await req.json());
    } catch {
      return apiError('VALIDATION_FAILED');
    }

    const rows = await deps.getMediaByIds(body.media_ids);
    if (rows.length === 0) return apiError('NOT_FOUND');

    const deleted: string[] = [];
    const byClub = new Map<string, { bytes: number; files: number; ids: string[] }>();

    for (const row of rows) {
      if (row.status === 'deleted') continue;
      const admin = await deps.isClubAdmin(userId, row.club_id);
      if (row.uploader_id !== userId && !admin) {
        return apiError('FORBIDDEN', { media_id: row.id });
      }
      const bucket = byClub.get(row.club_id) ?? { bytes: 0, files: 0, ids: [] };
      if (row.status === 'ready') {
        bucket.bytes += row.total_bytes;
        bucket.files += 1;
      }
      bucket.ids.push(row.id);
      byClub.set(row.club_id, bucket);
      deleted.push(row.id);
    }

    if (deleted.length === 0) {
      return apiOk({ deleted: [], quota: null });
    }

    const at = new Date(deps.nowMs()).toISOString();
    await deps.softDeleteMedia(deleted, at);

    let lastQuota: QuotaView | null = null;
    for (const [clubId, b] of byClub) {
      if (b.bytes > 0 || b.files > 0) {
        const snap = await deps.deductUsage({
          clubId,
          bytes: b.bytes,
          files: b.files,
        });
        lastQuota = {
          used_bytes: snap.used_bytes,
          reserved_bytes: snap.reserved_bytes,
          quota_bytes: snap.quota_bytes,
        };
      }
    }

    return apiOk({ deleted, quota: lastQuota });
  };
}

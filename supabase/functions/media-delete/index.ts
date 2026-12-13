// T-071 Edge: media-delete (05 §3.4)
import {
  adminClient,
  fetchMediaByIds,
  getCallerFromAuth,
  rpcIsClubAdmin,
} from '../_shared/media/supabaseAdapters.ts';
import type { StorageSnapshot } from '../_shared/media/types.ts';
import { createHandler } from './handler.ts';

const admin = adminClient();
const authRef = { current: null as string | null };

const handler = createHandler({
  getCaller: async (authorization) => {
    authRef.current = authorization;
    return getCallerFromAuth(authorization);
  },
  isClubAdmin: (_userId, clubId) => rpcIsClubAdmin(authRef.current, clubId),
  getMediaByIds: (ids) => fetchMediaByIds(admin, ids),
  softDeleteMedia: async (ids, deletedAt) => {
    await admin
      .from('media')
      .update({ status: 'deleted', deleted_at: deletedAt })
      .in('id', ids);
  },
  deductUsage: async ({ clubId, bytes, files }) => {
    const { data, error } = await admin.rpc('media_deduct_usage', {
      p_club_id: clubId,
      p_bytes: bytes,
      p_files: files,
    });
    if (error || !data) throw new Error(error?.message ?? 'deduct failed');
    const j = data as StorageSnapshot;
    return {
      used_bytes: Number(j.used_bytes),
      reserved_bytes: Number(j.reserved_bytes),
      quota_bytes: Number(j.quota_bytes),
      file_count: Number(j.file_count),
      last_alert_pct: Number(j.last_alert_pct),
    };
  },
  nowMs: () => Date.now(),
});

Deno.serve(handler);

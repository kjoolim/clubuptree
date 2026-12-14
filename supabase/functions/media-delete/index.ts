// T-071/T-075 Edge: media-delete (05 §3.4, FR-G07 service_role 경로)
import {
  adminClient,
  envClients,
  fetchMediaByIds,
  getCallerFromAuth,
  isClubAdminByUserId,
} from '../_shared/media/supabaseAdapters.ts';
import type { StorageSnapshot } from '../_shared/media/types.ts';
import { createHandler } from './handler.ts';
import { isServiceRoleBearer } from './serviceRole.ts';

const admin = adminClient();
const { serviceKey } = envClients();

const handler = createHandler({
  getCaller: getCallerFromAuth,
  isServiceRole: (authorization) => isServiceRoleBearer(authorization, serviceKey),
  isClubAdmin: (userId, clubId) => isClubAdminByUserId(admin, userId, clubId),
  getMediaByIds: (ids) => fetchMediaByIds(admin, ids),
  softDeleteMedia: async (ids, deletedAt) => {
    await admin
      .from('media')
      .update({ status: 'deleted', deleted_at: deletedAt })
      .in('id', ids);
  },
  markReportsRemoved: async (ids) => {
    await admin.rpc('mark_media_reports_removed', { p_media_ids: ids });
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

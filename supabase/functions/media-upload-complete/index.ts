// T-071 Edge: media-upload-complete (05 §3.2)
import { shouldTrustClaimedUploadBytes } from '../_shared/media/trustClaimed.ts';
import { createStorageProviderFromEnv } from '../_shared/providers/storage.ts';
import {
  adminClient,
  fetchReservation,
  getCallerFromAuth,
} from '../_shared/media/supabaseAdapters.ts';
import type { MediaRow, StorageSnapshot } from '../_shared/media/types.ts';
import { createHandler } from './handler.ts';

const admin = adminClient();
const storage = createStorageProviderFromEnv();

const handler = createHandler({
  getCaller: getCallerFromAuth,
  getReservation: (id) => fetchReservation(admin, id),
  listReservationMedia: async (reservationId) => {
    const { data } = await admin.from('media').select('*').eq('reservation_id', reservationId);
    return (data as MediaRow[]) ?? [];
  },
  deleteMedia: async (ids) => {
    if (ids.length === 0) return;
    await admin.from('media').delete().in('id', ids);
  },
  markMediaReady: async (id, patch) => {
    await admin
      .from('media')
      .update({
        status: 'ready',
        variants: patch.variants,
        total_bytes: patch.total_bytes,
      })
      .eq('id', id);
  },
  settleStorage: async ({ clubId, releaseReserved, addUsed, addFiles }) => {
    const { data, error } = await admin.rpc('media_settle_upload', {
      p_club_id: clubId,
      p_release_reserved: releaseReserved,
      p_add_used: addUsed,
      p_add_files: addFiles,
    });
    if (error || !data) throw new Error(error?.message ?? 'settle failed');
    const j = data as StorageSnapshot;
    return {
      used_bytes: Number(j.used_bytes),
      reserved_bytes: Number(j.reserved_bytes),
      quota_bytes: Number(j.quota_bytes),
      file_count: Number(j.file_count),
      last_alert_pct: Number(j.last_alert_pct),
    };
  },
  completeReservation: async (id, atIso) => {
    await admin.from('upload_reservations').update({ completed_at: atIso }).eq('id', id);
  },
  listClubAdmins: async (clubId) => {
    const { data } = await admin
      .from('club_members')
      .select('user_id')
      .eq('club_id', clubId)
      .eq('status', 'active')
      .in('role', ['owner', 'admin']);
    return (data ?? []).map((r) => r.user_id as string);
  },
  enqueueThresholdAlert: async ({ userId, clubId, pct }) => {
    await admin.rpc('enqueue_notification', {
      p_user_id: userId,
      p_club_id: clubId,
      p_key: 'storage.threshold',
      p_title_key: 'notif.storage.threshold.title',
      p_body_key: 'notif.storage.threshold.body',
      p_params: { pct },
      p_deeplink: '/storage',
      p_group_key: `storage.threshold:${clubId}:${pct}`,
    });
  },
  updateLastAlertPct: async (clubId, pct) => {
    await admin.from('storage_usage').update({ last_alert_pct: pct }).eq('club_id', clubId);
  },
  storage,
  // STORAGE_PROVIDER=memory(명시)일 때만. 요청 body로는 불가. R2 폴백 memory는 false(실패 닫힘).
  trustClaimedBytes: shouldTrustClaimedUploadBytes(Deno.env, storage),
  nowMs: () => Date.now(),
});

Deno.serve(handler);

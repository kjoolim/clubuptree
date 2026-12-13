// T-071 Edge: media-upload-init (05 §3.1)
import { createStorageProviderFromEnv } from '../_shared/providers/storage.ts';
import {
  adminClient,
  fetchAlbum,
  findDuplicates,
  getCallerFromAuth,
  lockStorage,
  planLimitsFromQuota,
  rpcIsClubAdmin,
  rpcIsClubMember,
  utcDayFromMs,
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
  isClubMember: (_userId, clubId) => rpcIsClubMember(authRef.current, clubId),
  isClubAdmin: (_userId, clubId) => rpcIsClubAdmin(authRef.current, clubId),
  getAlbum: (albumId) => fetchAlbum(admin, albumId),
  findDuplicateSha256: (clubId, hashes) => findDuplicates(admin, clubId, hashes),
  getDailyUsage: async (clubId, userId, day) => {
    const { data } = await admin
      .from('user_upload_daily')
      .select('bytes, files')
      .eq('club_id', clubId)
      .eq('user_id', userId)
      .eq('day', day)
      .maybeSingle();
    return { bytes: Number(data?.bytes ?? 0), files: Number(data?.files ?? 0) };
  },
  lockAndReadStorage: (clubId) => lockStorage(admin, clubId),
  getPlanLimits: async (_clubId, quotaBytes) => planLimitsFromQuota(quotaBytes),
  createReservation: async ({ clubId, userId, bytes, expiresAt }) => {
    const { data, error } = await admin
      .from('upload_reservations')
      .insert({ club_id: clubId, user_id: userId, bytes, expires_at: expiresAt })
      .select('id')
      .single();
    if (error || !data) throw new Error(error?.message ?? 'reservation insert failed');
    return data.id as string;
  },
  insertMediaReserved: async (rows) => {
    const { error } = await admin.from('media').insert(
      rows.map((r) => ({ ...r, status: 'reserved', provider: 'r2' })),
    );
    if (error) throw new Error(error.message);
  },
  bumpReserved: async (clubId, bytes) => {
    const { data, error } = await admin.rpc('media_bump_reserved', {
      p_club_id: clubId,
      p_bytes: bytes,
    });
    if (error || !data) throw new Error(error?.message ?? 'bump failed');
    const j = data as StorageSnapshot;
    return {
      used_bytes: Number(j.used_bytes),
      reserved_bytes: Number(j.reserved_bytes),
      quota_bytes: Number(j.quota_bytes),
      file_count: Number(j.file_count),
      last_alert_pct: Number(j.last_alert_pct),
    };
  },
  upsertDaily: async ({ clubId, userId, day, addBytes, addFiles }) => {
    const { data: existing } = await admin
      .from('user_upload_daily')
      .select('bytes, files')
      .eq('club_id', clubId)
      .eq('user_id', userId)
      .eq('day', day)
      .maybeSingle();
    if (existing) {
      await admin
        .from('user_upload_daily')
        .update({
          bytes: Number(existing.bytes) + addBytes,
          files: Number(existing.files) + addFiles,
        })
        .eq('club_id', clubId)
        .eq('user_id', userId)
        .eq('day', day);
    } else {
      await admin.from('user_upload_daily').insert({
        club_id: clubId,
        user_id: userId,
        day,
        bytes: addBytes,
        files: addFiles,
      });
    }
  },
  getIdempotent: async (userId, key) => {
    const { data } = await admin
      .from('media_edge_idempotency')
      .select('response')
      .eq('user_id', userId)
      .eq('scope', 'upload-init')
      .eq('key', key)
      .maybeSingle();
    return data?.response ?? null;
  },
  saveIdempotent: async (userId, key, response) => {
    await admin.from('media_edge_idempotency').upsert({
      user_id: userId,
      scope: 'upload-init',
      key,
      response,
    });
  },
  storage: createStorageProviderFromEnv(),
  nowMs: () => Date.now(),
  newId: () => crypto.randomUUID(),
  utcDay: utcDayFromMs,
});

Deno.serve(handler);

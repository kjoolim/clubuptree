// T-071: media-upload-complete — HEAD·매직 바이트 → ready, 실패분 예약 해제 (05 §3.2)
import { z } from 'https://esm.sh/zod@3.24.1';

import { corsPreflightResponse } from '../_shared/cors.ts';
import { detectMimeFromMagic, magicMatchesMime } from '../_shared/core/media/magicBytes.ts';
import { mediaObjectKey, nextAlertPct, usagePercent } from '../_shared/core/media/quota.ts';
import { apiError, apiOk } from '../_shared/media/errors.ts';
import type { MediaRow, QuotaView, ReservationRow, StorageSnapshot } from '../_shared/media/types.ts';
import type { StorageProvider } from '../_shared/providers/storage.ts';

const bodySchema = z.object({
  reservation_id: z.string().uuid(),
  completed: z.array(z.string().uuid()).default([]),
  failed: z.array(z.string().uuid()).default([]),
});

export type MediaUploadCompleteDeps = {
  getCaller: (authorization: string | null) => Promise<string | null>;
  getReservation: (id: string) => Promise<ReservationRow | null>;
  listReservationMedia: (reservationId: string) => Promise<MediaRow[]>;
  deleteMedia: (ids: string[]) => Promise<void>;
  markMediaReady: (
    id: string,
    patch: {
      variants: Record<string, { bytes: number; mime?: string }>;
      total_bytes: number;
    },
  ) => Promise<void>;
  settleStorage: (input: {
    clubId: string;
    releaseReserved: number;
    addUsed: number;
    addFiles: number;
  }) => Promise<StorageSnapshot>;
  completeReservation: (id: string, atIso: string) => Promise<void>;
  listClubAdmins: (clubId: string) => Promise<string[]>;
  enqueueThresholdAlert: (input: {
    userId: string;
    clubId: string;
    pct: number;
  }) => Promise<void>;
  updateLastAlertPct: (clubId: string, pct: number) => Promise<void>;
  storage: StorageProvider;
  nowMs: () => number;
  /**
   * 개발용 memory만: claimed variant 바이트로 ready (T-072).
   * index는 shouldTrustClaimedUploadBytes(env)로만 주입 — 요청 body에 없음.
   * handler도 storage.name==='memory'를 함께 요구(이중 가드).
   */
  trustClaimedBytes?: boolean;
};

function extFromVariants(variants: MediaRow['variants']): string {
  const mime =
    variants.lg?.mime ?? variants.th?.mime ?? variants.orig?.mime ?? 'image/jpeg';
  if (mime.includes('png')) return 'png';
  if (mime.includes('webp')) return 'webp';
  if (mime.includes('heic')) return 'heic';
  if (mime.includes('heif')) return 'heif';
  if (mime.includes('mp4')) return 'mp4';
  if (mime.includes('quicktime')) return 'mov';
  return 'jpg';
}

function claimedMime(variants: MediaRow['variants']): string {
  return variants.lg?.mime ?? variants.th?.mime ?? variants.orig?.mime ?? 'image/jpeg';
}

export function createHandler(deps: MediaUploadCompleteDeps) {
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

    const reservation = await deps.getReservation(body.reservation_id);
    if (!reservation) return apiError('NOT_FOUND');
    if (reservation.user_id !== userId) return apiError('FORBIDDEN');
    if (reservation.completed_at) return apiError('INVALID_STATE', { reason: 'already_completed' });

    const now = deps.nowMs();
    if (Date.parse(reservation.expires_at) < now) {
      return apiError('RESERVATION_EXPIRED');
    }

    const mediaList = await deps.listReservationMedia(reservation.id);
    const byId = new Map(mediaList.map((m) => [m.id, m]));
    const completedSet = new Set(body.completed);
    const failedSet = new Set(body.failed);

    for (const id of [...completedSet, ...failedSet]) {
      if (!byId.has(id)) return apiError('VALIDATION_FAILED', { media_id: id });
    }

    const ready: string[] = [];
    const rejected: { media_id: string; code: string }[] = [];
    let releaseReserved = 0;
    let addUsed = 0;
    let addFiles = 0;

    // 실패분: 메타 삭제 + 예약 해제
    const failIds = [...failedSet].filter((id) => byId.has(id));
    for (const id of failIds) {
      releaseReserved += byId.get(id)!.total_bytes;
    }
    if (failIds.length > 0) await deps.deleteMedia(failIds);

    // 완료분: HEAD + 매직. trust는 memory+명시 플래그일 때만(r2/minio는 항상 검증).
    const trustClaimed =
      deps.trustClaimedBytes === true && deps.storage.name === 'memory';

    for (const id of completedSet) {
      const row = byId.get(id)!;
      const ext = extFromVariants(row.variants);
      const mime = claimedMime(row.variants);
      const albumId = row.album_id;
      if (!albumId) {
        rejected.push({ media_id: id, code: 'INVALID_STATE' });
        releaseReserved += row.total_bytes;
        await deps.deleteMedia([id]);
        continue;
      }

      const actualVariants: Record<string, { bytes: number; mime?: string }> = {};
      let ok = true;
      let rejectCode = 'UPLOAD_INCOMPLETE';

      if (trustClaimed) {
        for (const variant of Object.keys(row.variants) as Array<'orig' | 'lg' | 'th'>) {
          actualVariants[variant] = {
            bytes: row.variants[variant]?.bytes ?? 0,
            mime,
          };
        }
      } else {
        for (const variant of Object.keys(row.variants) as Array<'orig' | 'lg' | 'th'>) {
          const key = mediaObjectKey({
            clubId: row.club_id,
            albumId,
            mediaId: id,
            variant,
            ext,
          });
          const head = await deps.storage.headObject(key);
          if (!head.exists) {
            ok = false;
            rejectCode = 'UPLOAD_INCOMPLETE';
            break;
          }
          actualVariants[variant] = {
            bytes: head.contentLength ?? row.variants[variant]?.bytes ?? 0,
            mime,
          };
        }

        if (ok) {
          // 대표 variant(lg 우선) 매직 바이트
          const probeVariant = actualVariants.lg
            ? 'lg'
            : actualVariants.orig
              ? 'orig'
              : 'th';
          const probeKey = mediaObjectKey({
            clubId: row.club_id,
            albumId,
            mediaId: id,
            variant: probeVariant,
            ext,
          });
          try {
            const range = await deps.storage.getObjectRange(probeKey, 0, 15);
            const detected = detectMimeFromMagic(range.bytes);
            if (!magicMatchesMime(mime, detected)) {
              ok = false;
              rejectCode = 'MAGIC_MISMATCH';
            }
          } catch {
            ok = false;
            rejectCode = 'MAGIC_MISMATCH';
          }
        }
      }

      if (!ok) {
        rejected.push({ media_id: id, code: rejectCode });
        releaseReserved += row.total_bytes;
        // 스토리지 객체 정리 시도
        for (const variant of Object.keys(row.variants) as Array<'orig' | 'lg' | 'th'>) {
          const key = mediaObjectKey({
            clubId: row.club_id,
            albumId,
            mediaId: id,
            variant,
            ext,
          });
          await deps.storage.deleteObject(key).catch(() => undefined);
        }
        await deps.deleteMedia([id]);
        continue;
      }

      const total = Object.values(actualVariants).reduce((s, v) => s + v.bytes, 0);
      await deps.markMediaReady(id, { variants: actualVariants, total_bytes: total });
      ready.push(id);
      releaseReserved += row.total_bytes;
      addUsed += total;
      addFiles += 1;
    }

    // 요청에 안 실린 reserved 행은 실패로 처리
    for (const row of mediaList) {
      if (completedSet.has(row.id) || failedSet.has(row.id)) continue;
      releaseReserved += row.total_bytes;
      await deps.deleteMedia([row.id]);
      rejected.push({ media_id: row.id, code: 'UPLOAD_INCOMPLETE' });
    }

    const after = await deps.settleStorage({
      clubId: reservation.club_id,
      releaseReserved,
      addUsed,
      addFiles,
    });
    await deps.completeReservation(reservation.id, new Date(now).toISOString());

    const pct = usagePercent(after.used_bytes, after.reserved_bytes, after.quota_bytes);
    const alert = nextAlertPct(pct, after.last_alert_pct);
    if (alert != null) {
      const admins = await deps.listClubAdmins(reservation.club_id);
      for (const adminId of admins) {
        await deps
          .enqueueThresholdAlert({ userId: adminId, clubId: reservation.club_id, pct: alert })
          .catch(() => undefined);
      }
      await deps.updateLastAlertPct(reservation.club_id, alert);
    }

    return apiOk({
      ready,
      rejected,
      quota: {
        used_bytes: after.used_bytes,
        reserved_bytes: after.reserved_bytes,
        quota_bytes: after.quota_bytes,
      } satisfies QuotaView,
    });
  };
}

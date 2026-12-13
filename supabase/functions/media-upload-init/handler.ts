// T-071: media-upload-init — 용량 예약·일일 한도·중복 해시·PUT 서명 URL (05 §3.1, FR-G03·G10·G11·G17)
import { z } from 'https://esm.sh/zod@3.24.1';

import { corsPreflightResponse } from '../_shared/cors.ts';
import {
  checkDailyUploadLimit,
  checkFileAgainstPlan,
  checkQuota,
  DEFAULT_DAILY_UPLOAD_BYTES,
  DEFAULT_DAILY_UPLOAD_FILES,
  mediaKeyPrefix,
  mediaObjectKey,
} from '../_shared/core/media/quota.ts';
import {
  extForMime,
  isSupportedUploadMime,
  kindForMime,
} from '../_shared/core/media/magicBytes.ts';
import { apiError, apiOk } from '../_shared/media/errors.ts';
import type {
  AlbumRow,
  InitFileResult,
  PlanLimits,
  QuotaView,
  StorageSnapshot,
} from '../_shared/media/types.ts';
import type { StorageProvider } from '../_shared/providers/storage.ts';
import { defaultUploadTtlSec } from '../_shared/providers/storage.ts';

const fileSchema = z.object({
  client_id: z.string().min(1).max(64),
  kind: z.enum(['image', 'video']),
  mime: z.string().min(3).max(64),
  sha256: z.string().regex(/^[a-fA-F0-9]{64}$/),
  variants: z.object({
    orig: z.number().int().min(0),
    lg: z.number().int().min(0),
    th: z.number().int().min(0),
  }),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  duration_ms: z.number().int().nonnegative().optional(),
});

const bodySchema = z.object({
  club_id: z.string().uuid(),
  album_id: z.string().uuid(),
  files: z.array(fileSchema).min(1).max(30),
});

export type MediaUploadInitDeps = {
  getCaller: (authorization: string | null) => Promise<string | null>;
  isClubMember: (userId: string, clubId: string) => Promise<boolean>;
  isClubAdmin: (userId: string, clubId: string) => Promise<boolean>;
  getAlbum: (albumId: string) => Promise<AlbumRow | null>;
  findDuplicateSha256: (
    clubId: string,
    hashes: string[],
  ) => Promise<{ sha256: string; media_id: string }[]>;
  getDailyUsage: (
    clubId: string,
    userId: string,
    day: string,
  ) => Promise<{ bytes: number; files: number }>;
  lockAndReadStorage: (clubId: string) => Promise<StorageSnapshot>;
  getPlanLimits: (clubId: string, quotaBytes: number) => Promise<PlanLimits>;
  createReservation: (input: {
    clubId: string;
    userId: string;
    bytes: number;
    expiresAt: string;
  }) => Promise<string>;
  insertMediaReserved: (
    rows: Array<{
      id: string;
      club_id: string;
      album_id: string;
      uploader_id: string;
      kind: 'image' | 'video';
      key_prefix: string;
      variants: Record<string, { bytes: number; mime: string }>;
      total_bytes: number;
      sha256: string;
      width: number | null;
      height: number | null;
      duration_ms: number | null;
      reservation_id: string;
    }>,
  ) => Promise<void>;
  bumpReserved: (clubId: string, bytes: number) => Promise<StorageSnapshot>;
  upsertDaily: (input: {
    clubId: string;
    userId: string;
    day: string;
    addBytes: number;
    addFiles: number;
  }) => Promise<void>;
  getIdempotent: (userId: string, key: string) => Promise<unknown | null>;
  saveIdempotent: (userId: string, key: string, response: unknown) => Promise<void>;
  storage: StorageProvider;
  nowMs: () => number;
  newId: () => string;
  utcDay: (ms: number) => string;
};

function fileBytes(v: { orig: number; lg: number; th: number }): number {
  return v.orig + v.lg + v.th;
}

export function createHandler(deps: MediaUploadInitDeps) {
  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') return corsPreflightResponse();
    if (req.method !== 'POST') return apiError('METHOD_NOT_ALLOWED');

    const userId = await deps.getCaller(req.headers.get('Authorization')).catch(() => null);
    if (!userId) return apiError('UNAUTHENTICATED');

    const idemKey = req.headers.get('Idempotency-Key');
    if (idemKey) {
      const cached = await deps.getIdempotent(userId, idemKey).catch(() => null);
      if (cached != null) return apiOk(cached);
    }

    let body: z.infer<typeof bodySchema>;
    try {
      body = bodySchema.parse(await req.json());
    } catch {
      return apiError('VALIDATION_FAILED');
    }

    if (!(await deps.isClubMember(userId, body.club_id))) return apiError('FORBIDDEN');

    const album = await deps.getAlbum(body.album_id);
    if (!album || album.club_id !== body.club_id) return apiError('NOT_FOUND');
    if (album.visibility === 'admins' && !(await deps.isClubAdmin(userId, body.club_id))) {
      return apiError('FORBIDDEN');
    }

    for (const f of body.files) {
      const mime = f.mime.toLowerCase();
      if (!isSupportedUploadMime(mime)) {
        return apiError('UNSUPPORTED_TYPE', { mime: f.mime, client_id: f.client_id });
      }
      if (kindForMime(mime) !== f.kind) {
        return apiError('VALIDATION_FAILED', {
          client_id: f.client_id,
          reason: 'kind_mime_mismatch',
        });
      }
      if (fileBytes(f.variants) <= 0) {
        return apiError('VALIDATION_FAILED', {
          client_id: f.client_id,
          reason: 'empty_variants',
        });
      }
    }

    const hashes = body.files.map((f) => f.sha256.toLowerCase());
    const dupes = await deps.findDuplicateSha256(body.club_id, hashes);
    if (dupes.length > 0) {
      return apiError('DUPLICATE_MEDIA', {
        duplicates: dupes.map((d) => ({
          sha256: d.sha256,
          media_id: d.media_id,
          client_id: body.files.find((f) => f.sha256.toLowerCase() === d.sha256)?.client_id,
        })),
      });
    }

    const now = deps.nowMs();
    const day = deps.utcDay(now);
    const requestBytes = body.files.reduce((s, f) => s + fileBytes(f.variants), 0);
    const daily = await deps.getDailyUsage(body.club_id, userId, day);
    const dailyCheck = checkDailyUploadLimit({
      usedBytesToday: daily.bytes,
      filesToday: daily.files,
      requestBytes,
      requestFiles: body.files.length,
      maxBytes: DEFAULT_DAILY_UPLOAD_BYTES,
      maxFiles: DEFAULT_DAILY_UPLOAD_FILES,
    });
    if (!dailyCheck.ok) {
      return apiError('DAILY_LIMIT_EXCEEDED', { detail: dailyCheck.detail });
    }

    const storage = await deps.lockAndReadStorage(body.club_id);
    const plan = await deps.getPlanLimits(body.club_id, storage.quota_bytes);

    for (const f of body.files) {
      if (!plan.original_quality && f.variants.orig > 0) {
        return apiError('FORBIDDEN', {
          reason: 'original_quality_not_allowed',
          client_id: f.client_id,
        });
      }
      const against = checkFileAgainstPlan(
        {
          kind: f.kind,
          bytes: fileBytes(f.variants),
          durationMs: f.duration_ms ?? null,
        },
        { maxVideoSec: plan.max_video_sec, maxVideoBytes: plan.max_video_bytes },
      );
      if (!against.ok) {
        return apiError('FILE_TOO_LARGE', { client_id: f.client_id, detail: against.detail });
      }
    }

    const quota = checkQuota({
      usedBytes: storage.used_bytes,
      reservedBytes: storage.reserved_bytes,
      requestBytes,
      quotaBytes: storage.quota_bytes,
    });
    if (!quota.ok) {
      return apiError('QUOTA_EXCEEDED', { remaining_bytes: quota.remainingBytes });
    }

    const expiresAt = new Date(now + 15 * 60 * 1000).toISOString();
    const reservationId = await deps.createReservation({
      clubId: body.club_id,
      userId,
      bytes: requestBytes,
      expiresAt,
    });

    const mediaRows: Parameters<MediaUploadInitDeps['insertMediaReserved']>[0] = [];
    const fileResults: InitFileResult[] = [];

    for (const f of body.files) {
      const mime = f.mime.toLowerCase();
      const mediaId = deps.newId();
      const ext = extForMime(mime);
      const prefix = mediaKeyPrefix(body.club_id, body.album_id, mediaId);
      const variantMeta: Record<string, { bytes: number; mime: string }> = {};
      const uploads: InitFileResult['uploads'] = {};

      for (const variant of ['orig', 'lg', 'th'] as const) {
        const size = f.variants[variant];
        if (size <= 0) continue;
        variantMeta[variant] = { bytes: size, mime };
        const key = mediaObjectKey({
          clubId: body.club_id,
          albumId: body.album_id,
          mediaId,
          variant,
          ext,
        });
        const signed = await deps.storage.signUrl({
          key,
          method: 'PUT',
          expiresInSec: defaultUploadTtlSec(),
          contentType: mime,
        });
        uploads[variant] = { url: signed.url, headers: signed.headers };
      }

      mediaRows.push({
        id: mediaId,
        club_id: body.club_id,
        album_id: body.album_id,
        uploader_id: userId,
        kind: f.kind,
        key_prefix: prefix,
        variants: variantMeta,
        total_bytes: fileBytes(f.variants),
        sha256: f.sha256.toLowerCase(),
        width: f.width ?? null,
        height: f.height ?? null,
        duration_ms: f.duration_ms ?? null,
        reservation_id: reservationId,
      });
      fileResults.push({ client_id: f.client_id, media_id: mediaId, uploads });
    }

    await deps.insertMediaReserved(mediaRows);
    const after = await deps.bumpReserved(body.club_id, requestBytes);
    await deps.upsertDaily({
      clubId: body.club_id,
      userId,
      day,
      addBytes: requestBytes,
      addFiles: body.files.length,
    });

    const response = {
      reservation_id: reservationId,
      expires_at: expiresAt,
      files: fileResults,
      quota: {
        used_bytes: after.used_bytes,
        reserved_bytes: after.reserved_bytes,
        quota_bytes: after.quota_bytes,
      } satisfies QuotaView,
    };

    if (idemKey) {
      await deps.saveIdempotent(userId, idemKey, response).catch(() => undefined);
    }
    return apiOk(response);
  };
}

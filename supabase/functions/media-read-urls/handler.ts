// T-071: media-read-urls — 회원·앨범 공개범위 확인 후 GET 서명 URL (05 §3.3, FR-G05·G06)
import { z } from 'https://esm.sh/zod@3.24.1';

import { corsPreflightResponse } from '../_shared/cors.ts';
import { mediaObjectKey } from '../_shared/core/media/quota.ts';
import { apiError, apiOk } from '../_shared/media/errors.ts';
import type { AlbumRow, MediaRow } from '../_shared/media/types.ts';
import type { StorageProvider } from '../_shared/providers/storage.ts';
import { defaultReadTtlSec } from '../_shared/providers/storage.ts';

const bodySchema = z.object({
  media_ids: z.array(z.string().uuid()).min(1).max(100),
  variant: z.enum(['th', 'lg', 'orig']).default('th'),
});

export type MediaReadUrlsDeps = {
  getCaller: (authorization: string | null) => Promise<string | null>;
  isClubMember: (userId: string, clubId: string) => Promise<boolean>;
  isClubAdmin: (userId: string, clubId: string) => Promise<boolean>;
  getMediaByIds: (ids: string[]) => Promise<MediaRow[]>;
  getAlbumsByIds: (ids: string[]) => Promise<AlbumRow[]>;
  storage: StorageProvider;
  nowMs: () => number;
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

export function createHandler(deps: MediaReadUrlsDeps) {
  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') return corsPreflightResponse();
    if (req.method !== 'POST') return apiError('METHOD_NOT_ALLOWED');

    const userId = await deps.getCaller(req.headers.get('Authorization')).catch(() => null);
    if (!userId) return apiError('UNAUTHENTICATED');

    let body: z.infer<typeof bodySchema>;
    try {
      body = bodySchema.parse(await req.json());
    } catch (e) {
      // max 100 초과 등
      return apiError('VALIDATION_FAILED');
    }

    const rows = await deps.getMediaByIds(body.media_ids);
    const albumIds = [
      ...new Set(rows.map((r) => r.album_id).filter((x): x is string => x != null)),
    ];
    const albums = await deps.getAlbumsByIds(albumIds);
    const albumMap = new Map(albums.map((a) => [a.id, a]));

    const memberCache = new Map<string, boolean>();
    const adminCache = new Map<string, boolean>();
    async function memberOf(clubId: string): Promise<boolean> {
      if (!memberCache.has(clubId)) {
        memberCache.set(clubId, await deps.isClubMember(userId!, clubId));
      }
      return memberCache.get(clubId)!;
    }
    async function adminOf(clubId: string): Promise<boolean> {
      if (!adminCache.has(clubId)) {
        adminCache.set(clubId, await deps.isClubAdmin(userId!, clubId));
      }
      return adminCache.get(clubId)!;
    }

    const urls: Record<string, { url: string; expires_at: string }> = {};
    const expiresIn = defaultReadTtlSec();
    const expiresAt = new Date(deps.nowMs() + expiresIn * 1000).toISOString();

    for (const row of rows) {
      // T-075: ready는 회원, hidden은 작성자·운영진만 (일반 회원·앨범·홈에서는 제외)
      const isAdmin = await adminOf(row.club_id);
      if (row.status === 'ready') {
        if (!(await memberOf(row.club_id))) continue;
      } else if (row.status === 'hidden') {
        if (!(await memberOf(row.club_id))) continue;
        if (row.uploader_id !== userId && !isAdmin) continue;
      } else {
        continue;
      }

      if (row.album_id) {
        const album = albumMap.get(row.album_id);
        if (!album) continue;
        if (album.visibility === 'admins' && !isAdmin) {
          // 운영진 전용 앨범 — 일반 회원 요청 시 해당 항목 제외 (08_TEST_PLAN)
          continue;
        }
      }

      if (!row.variants[body.variant]) continue;
      if (!row.album_id) continue;

      const key = mediaObjectKey({
        clubId: row.club_id,
        albumId: row.album_id,
        mediaId: row.id,
        variant: body.variant,
        ext: extFromVariants(row.variants),
      });
      const signed = await deps.storage.signUrl({
        key,
        method: 'GET',
        expiresInSec: expiresIn,
      });
      urls[row.id] = { url: signed.url, expires_at: expiresAt };
    }

    return apiOk({ urls });
  };
}

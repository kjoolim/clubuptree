import { z } from "zod";

import { getSupabase } from "../../lib/supabase/client";
import { errorCodeFromInvoke, MediaApiError } from "./errors";

const albumRow = z.object({
  id: z.string().uuid(),
  club_id: z.string().uuid(),
  event_id: z.string().uuid().nullable().optional(),
  title: z.string(),
  cover_media_id: z.string().uuid().nullable().optional(),
  visibility: z.enum(["members", "admins"]),
  created_by: z.string().uuid(),
  created_at: z.string(),
});

const mediaRow = z.object({
  id: z.string().uuid(),
  club_id: z.string().uuid(),
  album_id: z.string().uuid().nullable(),
  uploader_id: z.string().uuid(),
  kind: z.enum(["image", "video"]),
  status: z.string(),
  total_bytes: z.number(),
  width: z.number().nullable().optional(),
  height: z.number().nullable().optional(),
  duration_ms: z.number().nullable().optional(),
  created_at: z.string(),
  deleted_at: z.string().nullable().optional(),
});

const storageUsage = z.object({
  club_id: z.string().uuid(),
  used_bytes: z.number(),
  reserved_bytes: z.number(),
  quota_bytes: z.number(),
  file_count: z.number(),
});

const storageDashboard = z.object({
  club_id: z.string().uuid(),
  used_bytes: z.number(),
  reserved_bytes: z.number(),
  quota_bytes: z.number(),
  file_count: z.number(),
  last_alert_pct: z.number(),
  reconciled_at: z.string().nullable().optional(),
  usage_pct: z.number(),
  plan_code: z.string(),
  addons: z
    .array(z.object({ code: z.string(), qty: z.number() }))
    .optional()
    .default([]),
  billing_enabled: z.boolean().optional().default(false),
  albums: z.array(
    z.object({
      album_id: z.string().uuid(),
      title: z.string(),
      bytes: z.number(),
      file_count: z.number(),
    }),
  ),
  large_media: z.array(
    z.object({
      media_id: z.string().uuid(),
      album_id: z.string().uuid().nullable(),
      album_title: z.string().nullable(),
      kind: z.enum(["image", "video"]),
      total_bytes: z.number(),
      created_at: z.string(),
    }),
  ),
});

const initFileResult = z.object({
  client_id: z.string(),
  media_id: z.string().uuid(),
  uploads: z.record(
    z.string(),
    z.object({
      url: z.string(),
      headers: z.record(z.string(), z.string()).optional().default({}),
    }),
  ),
});

const initResponse = z.object({
  reservation_id: z.string().uuid(),
  expires_at: z.string(),
  files: z.array(initFileResult),
  quota: z
    .object({
      used_bytes: z.number(),
      reserved_bytes: z.number(),
      quota_bytes: z.number(),
    })
    .optional(),
});

const completeResponse = z.object({
  ready: z.array(z.string().uuid()),
  rejected: z.array(z.object({ media_id: z.string().uuid(), code: z.string() })),
  quota: z
    .object({
      used_bytes: z.number(),
      reserved_bytes: z.number(),
      quota_bytes: z.number(),
    })
    .optional(),
});

const readUrlsResponse = z.object({
  urls: z.record(
    z.string(),
    z.object({ url: z.string(), expires_at: z.string() }),
  ),
});

export type Album = z.infer<typeof albumRow>;
export type MediaItem = z.infer<typeof mediaRow>;
export type StorageUsage = z.infer<typeof storageUsage>;
export type StorageDashboard = z.infer<typeof storageDashboard>;
export type UploadInitResult = z.infer<typeof initResponse>;

async function invokeEdge<T>(
  name: string,
  body: unknown,
  schema: z.ZodType<T>,
  idempotencyKey?: string,
): Promise<T> {
  const headers: Record<string, string> = {};
  if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
  const { data, error } = await getSupabase().functions.invoke(name, {
    body: body as Record<string, unknown>,
    headers,
  });
  if (error) throw new MediaApiError(await errorCodeFromInvoke(error));
  if (data && typeof data === "object" && "error" in data) {
    const code = (data as { error?: { code?: string } }).error?.code;
    throw new MediaApiError(
      (code as MediaApiError["code"]) ?? "INTERNAL",
    );
  }
  return schema.parse(data);
}

/** SCR-419 — 클럽 앨범 목록 (RLS albums_select_member) */
export async function listAlbums(clubId: string): Promise<Album[]> {
  const { data, error } = await getSupabase()
    .from("albums")
    .select(
      "id, club_id, event_id, title, cover_media_id, visibility, created_by, created_at",
    )
    .eq("club_id", clubId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return z.array(albumRow).parse(data ?? []);
}

export async function getAlbum(albumId: string): Promise<Album | null> {
  const { data, error } = await getSupabase()
    .from("albums")
    .select(
      "id, club_id, event_id, title, cover_media_id, visibility, created_by, created_at",
    )
    .eq("id", albumId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return albumRow.parse(data);
}

export async function createAlbum(input: {
  clubId: string;
  title: string;
  visibility?: "members" | "admins";
  eventId?: string | null;
  createdBy: string;
}): Promise<Album> {
  const { data, error } = await getSupabase()
    .from("albums")
    .insert({
      club_id: input.clubId,
      title: input.title.trim().slice(0, 80),
      visibility: input.visibility ?? "members",
      event_id: input.eventId ?? null,
      created_by: input.createdBy,
    })
    .select(
      "id, club_id, event_id, title, cover_media_id, visibility, created_by, created_at",
    )
    .single();
  if (error) throw error;
  return albumRow.parse(data);
}

/** 앨범별 ready 미디어 수 (이미지·영상) */
export async function countAlbumMedia(
  albumId: string,
): Promise<{ images: number; videos: number }> {
  const { data, error } = await getSupabase()
    .from("media")
    .select("kind")
    .eq("album_id", albumId)
    .eq("status", "ready")
    .is("deleted_at", null);
  if (error) throw error;
  let images = 0;
  let videos = 0;
  for (const row of data ?? []) {
    if (row.kind === "video") videos += 1;
    else images += 1;
  }
  return { images, videos };
}

/** 앨범 미디어. 운영진·작성자 화면에서는 hidden 포함(T-075). 회원 그리드는 ready만. */
export async function listAlbumMedia(
  albumId: string,
  opts?: { includeHidden?: boolean },
): Promise<MediaItem[]> {
  let q = getSupabase()
    .from("media")
    .select(
      "id, club_id, album_id, uploader_id, kind, status, total_bytes, width, height, duration_ms, created_at, deleted_at",
    )
    .eq("album_id", albumId)
    .is("deleted_at", null)
    .order("created_at", { ascending: false });
  if (opts?.includeHidden) {
    q = q.in("status", ["ready", "hidden"]);
  } else {
    q = q.eq("status", "ready");
  }
  const { data, error } = await q;
  if (error) throw error;
  return z.array(mediaRow).parse(data ?? []);
}

export async function getMedia(mediaId: string): Promise<MediaItem | null> {
  const { data, error } = await getSupabase()
    .from("media")
    .select(
      "id, club_id, album_id, uploader_id, kind, status, total_bytes, width, height, duration_ms, created_at, deleted_at",
    )
    .eq("id", mediaId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return mediaRow.parse(data);
}

/** 운영진만 SELECT 가능 (P7). 회원이면 null. */
export async function getStorageUsage(
  clubId: string,
): Promise<StorageUsage | null> {
  const { data, error } = await getSupabase()
    .from("storage_usage")
    .select("club_id, used_bytes, reserved_bytes, quota_bytes, file_count")
    .eq("club_id", clubId)
    .maybeSingle();
  if (error) {
    // RLS로 안 보이면 빈 결과
    if (error.code === "PGRST116" || error.code === "42501") return null;
    throw error;
  }
  if (!data) return null;
  return storageUsage.parse(data);
}

/** SCR-422 운영진 용량 대시보드 (FR-G12). 회원·비회원은 거부. */
export async function getStorageDashboard(
  clubId: string,
): Promise<StorageDashboard> {
  const { data, error } = await getSupabase().rpc("get_storage_dashboard", {
    p_club_id: clubId,
  });
  if (error) throw error;
  return storageDashboard.parse(data);
}

export async function mediaUploadInit(input: {
  clubId: string;
  albumId: string;
  files: Array<{
    client_id: string;
    kind: "image" | "video";
    mime: string;
    sha256: string;
    variants: { orig: number; lg: number; th: number };
    width?: number;
    height?: number;
  }>;
  idempotencyKey?: string;
}): Promise<UploadInitResult> {
  return invokeEdge(
    "media-upload-init",
    {
      club_id: input.clubId,
      album_id: input.albumId,
      files: input.files,
    },
    initResponse,
    input.idempotencyKey,
  );
}

export async function mediaUploadComplete(input: {
  reservationId: string;
  completed: string[];
  failed: string[];
}): Promise<z.infer<typeof completeResponse>> {
  return invokeEdge(
    "media-upload-complete",
    {
      reservation_id: input.reservationId,
      completed: input.completed,
      failed: input.failed,
    },
    completeResponse,
  );
}

export async function mediaReadUrls(input: {
  mediaIds: string[];
  variant: "th" | "lg" | "orig";
}): Promise<Record<string, { url: string; expires_at: string }>> {
  if (input.mediaIds.length === 0) return {};
  const res = await invokeEdge(
    "media-read-urls",
    { media_ids: input.mediaIds, variant: input.variant },
    readUrlsResponse,
  );
  return res.urls;
}

export async function mediaDelete(mediaIds: string[]): Promise<void> {
  if (mediaIds.length === 0) return;
  await invokeEdge(
    "media-delete",
    { media_ids: mediaIds },
    z.object({ deleted: z.array(z.string()).optional() }).passthrough(),
  );
}

export const mediaReportReasons = [
  "inappropriate",
  "spam",
  "harassment",
  "privacy",
  "other",
] as const;

export type MediaReportReason = (typeof mediaReportReasons)[number];

const reportResult = z.object({
  media_id: z.string().uuid(),
  created: z.boolean(),
});

const mediaReportRow = z.object({
  id: z.string().uuid(),
  media_id: z.string().uuid(),
  reporter: z.string().uuid(),
  reason: z.string(),
  status: z.string(),
  created_at: z.string(),
  uploader_id: z.string().uuid().optional(),
  album_id: z.string().uuid().nullable().optional(),
  kind: z.string().optional(),
  media_status: z.string().optional(),
});

export type MediaReport = z.infer<typeof mediaReportRow>;

/** FR-G07 — 회원 신고 (자기 미디어·중복은 서버에서 처리) */
export async function reportMedia(
  mediaId: string,
  reason: MediaReportReason,
): Promise<{ media_id: string; created: boolean }> {
  const { data, error } = await getSupabase().rpc("report_media", {
    p_media_id: mediaId,
    p_reason: reason,
  });
  if (error) throw error;
  return reportResult.parse(data);
}

/** FR-G07 — 운영진 숨김 */
export async function hideMedia(mediaId: string): Promise<void> {
  const { error } = await getSupabase().rpc("hide_media", {
    p_media_id: mediaId,
  });
  if (error) throw error;
}

/** FR-G07 — 운영진 숨김 해제 */
export async function unhideMedia(mediaId: string): Promise<void> {
  const { error } = await getSupabase().rpc("unhide_media", {
    p_media_id: mediaId,
  });
  if (error) throw error;
}

/** FR-G07 — 운영진 신고 목록 (신고자 포함) */
export async function listMediaReports(
  clubId: string,
  status: "open" | "hidden" | "dismissed" | "removed" = "open",
): Promise<MediaReport[]> {
  const { data, error } = await getSupabase().rpc("list_media_reports", {
    p_club_id: clubId,
    p_status: status,
    p_limit: 50,
  });
  if (error) throw error;
  return z.array(mediaReportRow).parse(data ?? []);
}

export async function dismissMediaReport(reportId: string): Promise<void> {
  const { error } = await getSupabase().rpc("dismiss_media_report", {
    p_report_id: reportId,
  });
  if (error) throw error;
}

/** 홈 갤러리: 최근 ready 이미지 (클럽 단위) */
export async function listRecentClubMedia(
  clubId: string,
  limit = 6,
): Promise<MediaItem[]> {
  const { data, error } = await getSupabase()
    .from("media")
    .select(
      "id, club_id, album_id, uploader_id, kind, status, total_bytes, width, height, duration_ms, created_at, deleted_at",
    )
    .eq("club_id", clubId)
    .eq("status", "ready")
    .eq("kind", "image")
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return z.array(mediaRow).parse(data ?? []);
}

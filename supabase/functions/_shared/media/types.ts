/** T-071 media Edge 공유 타입 */

export type StorageSnapshot = {
  used_bytes: number;
  reserved_bytes: number;
  quota_bytes: number;
  file_count: number;
  last_alert_pct: number;
};

export type PlanLimits = {
  code: string;
  max_video_sec: number;
  max_video_bytes: number;
  original_quality: boolean;
};

export type AlbumRow = {
  id: string;
  club_id: string;
  visibility: 'members' | 'admins';
};

export type MediaRow = {
  id: string;
  club_id: string;
  album_id: string | null;
  uploader_id: string;
  kind: 'image' | 'video';
  status: 'reserved' | 'ready' | 'hidden' | 'deleted';
  key_prefix: string;
  variants: Record<string, { bytes?: number; mime?: string }>;
  total_bytes: number;
  sha256: string;
  reservation_id: string | null;
  width?: number | null;
  height?: number | null;
  duration_ms?: number | null;
};

export type ReservationRow = {
  id: string;
  club_id: string;
  user_id: string;
  bytes: number;
  expires_at: string;
  completed_at: string | null;
};

export type QuotaView = {
  used_bytes: number;
  reserved_bytes: number;
  quota_bytes: number;
};

export type InitFileInput = {
  client_id: string;
  kind: 'image' | 'video';
  mime: string;
  sha256: string;
  variants: { orig: number; lg: number; th: number };
  width?: number;
  height?: number;
  duration_ms?: number;
};

export type InitFileResult = {
  client_id: string;
  media_id: string;
  uploads: Record<string, { url: string; headers: Record<string, string> }>;
};

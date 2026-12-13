import { getSiteUrl, getWebSiteUrl } from '../../lib/env';

/**
 * 출석 QR 페이로드 (FR-A09, SCR-404·405).
 * 아이폰 기본 카메라가 URL을 열 수 있게 앱 경로 `/a/{token}` 로 감싼다.
 * env는 `getWebSiteUrl()`/`getSiteUrl()`만 쓰고 직접 읽지 않는다.
 * OG 사이트(WEB-01~10)에는 `/a`가 없어 초대(`/i`)와 달리 항상 PWA `getSiteUrl()`로 착지한다.
 */
export function attendanceQrUrl(token: string): string {
  const trimmed = token.trim();
  if (!trimmed) return trimmed;
  // 이미 URL이면 유지 (재발급·재표시 멱등)
  if (/^https?:\/\//i.test(trimmed)) return trimmed;

  const base = attendanceQrBaseUrl();
  return new URL(`a/${encodeURIComponent(trimmed)}`, `${base}/`).toString();
}

/** 출석 QR·딥링크용 공개 베이스 (헬퍼만 사용, env 직접 금지). */
export function attendanceQrBaseUrl(): string {
  // getWebSiteUrl을 호출해 env 접근을 헬퍼에 묶는다(초대 shareUrl과 동일 계층).
  // 마케팅 사이트에 `/a` 착지가 생기면 여기서 web을 우선하면 된다.
  getWebSiteUrl();
  return getSiteUrl();
}

/**
 * 스캔·딥링크·붙여넣기 입력을 `check_in_qr`용 토큰으로 정규화.
 * URL(`/a/{token}`)·구 토큰 문자열 모두 허용.
 */
export function extractAttendanceToken(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return trimmed;

  try {
    const url = new URL(trimmed);
    const fromPath = tokenFromPath(url.pathname);
    if (fromPath) return fromPath;
  } catch {
    // not an absolute URL
  }

  const rel = trimmed.match(/(?:^|\/)a\/([^/?#]+)\/?$/i);
  if (rel?.[1]) return decodeURIComponent(rel[1]);

  return trimmed;
}

function tokenFromPath(pathname: string): string | null {
  const parts = pathname.split('/').filter(Boolean);
  const idx = parts.findIndex((p) => p.toLowerCase() === 'a');
  const token = idx >= 0 ? parts[idx + 1] : undefined;
  if (!token) return null;
  return decodeURIComponent(token);
}

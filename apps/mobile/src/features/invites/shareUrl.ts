import { getSiteUrl, getWebSiteUrl } from '../../lib/env';

/**
 * 초대 공유 URL (T-013, 03 §15.1, WEB-02).
 * `getWebSiteUrl()`(`EXPO_PUBLIC_WEB_URL`)이 있으면 `/i/{code}`(OG),
 * 없으면 웹앱 `/invite/{code}`.
 */
export function inviteShareUrl(code: string): string {
  const trimmed = code.trim().toUpperCase();
  const web = getWebSiteUrl();
  if (web) {
    return new URL(`/i/${encodeURIComponent(trimmed)}`, `${web}/`).toString();
  }
  return new URL(`/invite/${encodeURIComponent(trimmed)}`, `${getSiteUrl()}/`).toString();
}

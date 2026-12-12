import { getMarketingSiteUrl } from '../../lib/env';

/** 카톡 OG용 마케팅 착지 URL — `/i/{code}` (T-013, 03 §15.1, WEB-02) */
export function inviteShareUrl(code: string): string {
  const trimmed = code.trim().toUpperCase();
  return new URL(`/i/${encodeURIComponent(trimmed)}`, `${getMarketingSiteUrl()}/`).toString();
}

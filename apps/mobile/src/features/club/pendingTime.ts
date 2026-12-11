/** 가입 신청 시각 상대 문구 (T-014a). nowMs를 주입해 테스트가 고정된다 */
export function formatPendingRequestedAt(
  requestedAtMs: number,
  nowMs: number,
  t: (key: string, opts?: Record<string, unknown>) => string,
): string {
  const diff = Math.max(0, nowMs - requestedAtMs);
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (diff < hour) {
    const n = Math.max(1, Math.floor(diff / minute));
    return t('club.manage.requestedMinutes', { count: n });
  }
  if (diff < day) {
    const n = Math.floor(diff / hour);
    return t('club.manage.requestedHours', { count: n });
  }
  if (diff < 2 * day) return t('club.manage.requestedYesterday');
  const n = Math.floor(diff / day);
  return t('club.manage.requestedDays', { count: n });
}

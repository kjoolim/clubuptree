/** 저장 용량 표시 (한글로 짧게) */
export function formatBytes(bytes: number, locale = "ko"): string {
  const n = Math.max(0, bytes);
  if (n < 1024) return `${n}B`;
  const kb = n / 1024;
  if (kb < 1024) {
    return new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(kb) + "KB";
  }
  const mb = kb / 1024;
  if (mb < 1024) {
    return new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(mb) + "MB";
  }
  const gb = mb / 1024;
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(gb) + "GB";
}

export function usagePercent(used: number, reserved: number, quota: number): number {
  if (quota <= 0) return 0;
  return Math.min(100, Math.round(((used + reserved) / quota) * 100));
}

export function formatDurationMs(ms: number): string {
  const sec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

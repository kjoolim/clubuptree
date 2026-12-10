import { formatDateLabel, formatTimeLabel, utcToZoned } from "../../lib/datetime";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** 홈 다음 일정: 아직 끝나지 않은 가장 이른 일정 (끝 시각이 없으면 시작 시각 기준) */
export function pickNextEvent<T extends { starts_at: string; ends_at?: string | null }>(
  rows: T[],
  now: number,
): T | null {
  return (
    rows
      .filter((r) => new Date(r.ends_at ?? r.starts_at).getTime() >= now)
      .sort((a, b) => a.starts_at.localeCompare(b.starts_at))[0] ?? null
  );
}

/** 카드 맨 위 줄 "다음 일정 · 마감까지 1일" (IMPLEMENTATION_GUIDE §5.1 home.nextEvent.label) */
export function nextEventLabel(
  deadline: string | null | undefined,
  now: number,
): { key: string; params?: { count: number } } {
  if (!deadline) return { key: "home.nextEvent.label" };
  const left = new Date(deadline).getTime() - now;
  if (left < 0) return { key: "home.nextEvent.labelClosed" };
  if (left >= DAY)
    return { key: "home.nextEvent.labelDays", params: { count: Math.floor(left / DAY) } };
  return {
    key: "home.nextEvent.labelHours",
    params: { count: Math.max(1, Math.ceil(left / HOUR)) },
  };
}

/** "12월 12일 (토) 오후 3:00 · 족구장 A" */
export function nextEventWhen(
  startsAt: string,
  place: string | null | undefined,
  tz: string,
  locale: string,
): string {
  const at = utcToZoned(startsAt, tz);
  const when = `${formatDateLabel(at.date, locale)} ${formatTimeLabel(at.time, locale)}`;
  return place ? `${when} · ${place}` : when;
}

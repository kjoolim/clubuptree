// 날짜·시각 입력값(사용자 타임존의 'YYYY-MM-DD' · 'HH:mm') ↔ UTC 변환과 표시 문구.
// 저장은 UTC ISO, 입력·표시는 사용자 타임존 (AGENTS.md 규칙 7).

export type LocalParts = { date: string; time: string };

const pad = (n: number) => String(n).padStart(2, '0');

function ymd(date: string): [number, number, number] {
  const [y = 0, m = 1, d = 1] = date.split('-').map(Number);
  return [y, m, d];
}

function hm(time: string): [number, number] {
  const [h = 0, m = 0] = time.split(':').map(Number);
  return [h, m];
}

export function deviceTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Seoul';
}

export function isDate(value: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]);
}

export function isTime(value: string) {
  const m = /^(\d{2}):(\d{2})$/.exec(value);
  return Boolean(m && Number(m[1]) < 24 && Number(m[2]) < 60);
}

function partsInZone(ts: number, timeZone: string) {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const out: Record<string, number> = {};
  for (const p of f.formatToParts(new Date(ts))) {
    if (p.type !== 'literal') out[p.type] = Number(p.value);
  }
  return out as { year: number; month: number; day: number; hour: number; minute: number; second: number };
}

function zoneOffsetMs(ts: number, timeZone: string) {
  const p = partsInZone(ts, timeZone);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ts / 1000) * 1000;
}

/** 사용자 타임존의 날짜·시각 → UTC Date */
export function zonedToUtc(date: string, time: string, timeZone: string): Date | null {
  if (!isDate(date) || !isTime(time)) return null;
  const [y, mo, d] = ymd(date);
  const [h, mi] = hm(time);
  const wall = Date.UTC(y, mo - 1, d, h, mi);
  let ts = wall - zoneOffsetMs(wall, timeZone);
  ts = wall - zoneOffsetMs(ts, timeZone);
  return new Date(ts);
}

/** UTC 시각 → 사용자 타임존의 날짜·시각 */
export function utcToZoned(at: Date | string, timeZone: string): LocalParts {
  const p = partsInZone(new Date(at).getTime(), timeZone);
  return { date: `${p.year}-${pad(p.month)}-${pad(p.day)}`, time: `${pad(p.hour)}:${pad(p.minute)}` };
}

export function addDays(date: string, days: number): string {
  const [y, mo, d] = ymd(date);
  const t = new Date(Date.UTC(y, mo - 1, d + days));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** 같은 날 안에서 분 더하기. 자정을 넘으면 null */
export function addMinutesSameDay(time: string, minutes: number): string | null {
  if (!isTime(time)) return null;
  const [h, m] = hm(time);
  const total = h * 60 + m + minutes;
  if (total < 0 || total >= 24 * 60) return null;
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}

/** 0=일 … 6=토 */
export function weekdayOf(date: string): number {
  const [y, mo, d] = ymd(date);
  return new Date(Date.UTC(y, mo - 1, d)).getUTCDay();
}

/** '12월 19일 (토)' · 'Sat, Dec 19' */
export function formatDateLabel(date: string, locale: string): string {
  if (!isDate(date)) return '';
  const [y, mo, d] = ymd(date);
  const at = new Date(Date.UTC(y, mo - 1, d, 12));
  if (locale.startsWith('ko')) {
    const wd = new Intl.DateTimeFormat('ko-KR', { timeZone: 'UTC', weekday: 'short' }).format(at);
    return `${mo}월 ${d}일 (${wd})`;
  }
  return new Intl.DateTimeFormat(locale, { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' }).format(at);
}

/** '오전 7:00' · '7:00 AM' */
export function formatTimeLabel(time: string, locale: string): string {
  if (!isTime(time)) return '';
  const [h, m] = hm(time);
  return new Intl.DateTimeFormat(locale.startsWith('ko') ? 'ko-KR' : locale, {
    timeZone: 'UTC',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(Date.UTC(2000, 0, 1, h, m)));
}

/** '12월 20일 (일) 오전 7:30' · 'Sun, Dec 20 7:30 AM' (초 없이, 목록·카드 공통) */
export function formatDateTimeLabel(iso: string | Date, timeZone: string, locale: string): string {
  const at = utcToZoned(iso, timeZone);
  const date = formatDateLabel(at.date, locale);
  const time = formatTimeLabel(at.time, locale);
  if (!date || !time) return date || time;
  return `${date} ${time}`;
}

/**
 * 반복 일정 규칙 (FR-A31, 04_DATA_MODEL §3-1 event_series).
 * 시각은 클럽 시간대의 벽시계 값('YYYY-MM-DDTHH:mm')으로만 다룬다. UTC 변환은 저장하는 쪽이 한다.
 * 같은 계산을 DB(`_series_occurrences`)도 하므로 바꿀 때는 recurrence.vectors.json과 pgTAP를 함께 갱신한다.
 */

/** 0=일요일 … 6=토요일 */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export type MonthlyNth = 1 | 2 | 3 | 4 | -1;

export type RecurrenceRule =
  | { freq: "weekly"; interval: 1 | 2; byDay: Weekday[] }
  | { freq: "monthly"; byWeekday: { nth: MonthlyNth; weekday: Weekday } }
  | { freq: "monthly"; byMonthDay: number };

export type RecurrenceResult<T> =
  { ok: true; value: T } | { ok: false; error: "VALIDATION_FAILED" };

export type ExpandInput = {
  rrule: string;
  /** 첫 회 기준 'YYYY-MM-DDTHH:mm' (클럽 시간대) */
  dtstart: string;
  /** 이 날짜까지 포함 'YYYY-MM-DD' */
  untilDate?: string | null;
  /** 최대 횟수 1..200 */
  maxCount?: number | null;
  /** 이 날짜 전까지만(제외) — '계속' 시리즈를 미리 만드는 범위 */
  horizonDate?: string | null;
  /** 돌려줄 최대 개수 */
  limit: number;
};

export const MAX_SERIES_COUNT = 200;
const MONTH_SCAN_LIMIT = 1200;

const CODES = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"] as const;
const fail = { ok: false, error: "VALIDATION_FAILED" } as const;

/** 1970-01-01부터 날짜 수 (proleptic Gregorian) */
export function daysFromCivil(y: number, m: number, d: number): number {
  const yy = m <= 2 ? y - 1 : y;
  const era = Math.floor(yy / 400);
  const yoe = yy - era * 400;
  const mp = (m + 9) % 12;
  const doy = Math.floor((153 * mp + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

export function civilFromDays(n: number): { y: number; m: number; d: number } {
  const z = n + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor(
    (doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365,
  );
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp < 10 ? mp + 3 : mp - 9;
  return { y: yoe + era * 400 + (m <= 2 ? 1 : 0), m, d };
}

export function daysInMonth(y: number, m: number): number {
  return daysFromCivil(m === 12 ? y + 1 : y, m === 12 ? 1 : m + 1, 1) - daysFromCivil(y, m, 1);
}

export function weekdayOfDays(n: number): Weekday {
  return ((((n + 4) % 7) + 7) % 7) as Weekday;
}

const pad = (n: number) => String(n).padStart(2, "0");

function formatDays(n: number): string {
  const { y, m, d } = civilFromDays(n);
  return `${y}-${pad(m)}-${pad(d)}`;
}

function parseDate(s: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo)) return null;
  return daysFromCivil(y, mo, d);
}

export function parseRRule(rrule: string): RecurrenceResult<RecurrenceRule> {
  const parts = rrule.trim().toUpperCase().split(";");
  const kv = new Map<string, string>();
  for (const part of parts) {
    const [k, v, extra] = part.split("=");
    if (!k || !v || extra !== undefined || kv.has(k)) return fail;
    kv.set(k, v);
  }
  const freq = kv.get("FREQ");
  if (freq === "WEEKLY") {
    if ([...kv.keys()].some((k) => !["FREQ", "INTERVAL", "BYDAY"].includes(k))) return fail;
    const interval = kv.get("INTERVAL") ?? "1";
    if (interval !== "1" && interval !== "2") return fail;
    const codes = (kv.get("BYDAY") ?? "").split(",");
    const days = codes.map((c) => CODES.indexOf(c as (typeof CODES)[number]));
    if (days.some((d) => d < 0) || new Set(days).size !== days.length) return fail;
    const byDay = (days as Weekday[]).sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
    return { ok: true, value: { freq: "weekly", interval: interval === "1" ? 1 : 2, byDay } };
  }
  if (freq === "MONTHLY") {
    if ([...kv.keys()].some((k) => !["FREQ", "INTERVAL", "BYDAY", "BYMONTHDAY"].includes(k))) {
      return fail;
    }
    if ((kv.get("INTERVAL") ?? "1") !== "1") return fail;
    const byDay = kv.get("BYDAY");
    const byMonthDay = kv.get("BYMONTHDAY");
    if ((byDay === undefined) === (byMonthDay === undefined)) return fail;
    if (byDay !== undefined) {
      const m = /^(-1|[1-4])(SU|MO|TU|WE|TH|FR|SA)$/.exec(byDay);
      if (!m) return fail;
      return {
        ok: true,
        value: {
          freq: "monthly",
          byWeekday: {
            nth: Number(m[1]) as MonthlyNth,
            weekday: CODES.indexOf(m[2] as (typeof CODES)[number]) as Weekday,
          },
        },
      };
    }
    if (!/^(-1|[1-9]|[12]\d|3[01])$/.test(byMonthDay ?? "")) return fail;
    return { ok: true, value: { freq: "monthly", byMonthDay: Number(byMonthDay) } };
  }
  return fail;
}

/** 저장용 정규 문자열 */
export function formatRRule(rule: RecurrenceRule): string {
  if (rule.freq === "weekly") {
    const days = [...rule.byDay].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
    return `FREQ=WEEKLY;INTERVAL=${rule.interval};BYDAY=${days.map((d) => CODES[d]).join(",")}`;
  }
  if ("byWeekday" in rule) {
    return `FREQ=MONTHLY;BYDAY=${rule.byWeekday.nth}${CODES[rule.byWeekday.weekday]}`;
  }
  return `FREQ=MONTHLY;BYMONTHDAY=${rule.byMonthDay}`;
}

function monthlyDate(rule: Extract<RecurrenceRule, { freq: "monthly" }>, y: number, m: number) {
  const len = daysInMonth(y, m);
  if ("byMonthDay" in rule) {
    const d = rule.byMonthDay === -1 ? len : rule.byMonthDay;
    return d > len ? null : daysFromCivil(y, m, d);
  }
  const { nth, weekday } = rule.byWeekday;
  if (nth === -1) {
    const last = daysFromCivil(y, m, len);
    return last - ((weekdayOfDays(last) - weekday + 7) % 7);
  }
  const first = daysFromCivil(y, m, 1);
  return first + ((weekday - weekdayOfDays(first) + 7) % 7) + (nth - 1) * 7;
}

/** 규칙에 맞는 회차를 순서대로 펼친다. 첫 회는 dtstart 날짜 이후 처음 맞는 날. */
export function expandRecurrence(input: ExpandInput): RecurrenceResult<string[]> {
  const parsed = parseRRule(input.rrule);
  if (!parsed.ok) return parsed;
  const rule = parsed.value;
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})$/.exec(input.dtstart);
  if (!m || Number(m[2]) > 23 || Number(m[3]) > 59) return fail;
  const start = parseDate(m[1] as string);
  if (start === null) return fail;
  const time = `${m[2]}:${m[3]}`;
  const until = input.untilDate ? parseDate(input.untilDate) : null;
  if (input.untilDate && until === null) return fail;
  const horizon = input.horizonDate ? parseDate(input.horizonDate) : null;
  if (input.horizonDate && horizon === null) return fail;
  const max = input.maxCount ?? null;
  if (max !== null && (!Number.isInteger(max) || max < 1 || max > MAX_SERIES_COUNT)) return fail;
  // 200회 제한은 max_count에만. '계속' 시리즈를 이어 만들 때는 처음부터 다시 펼치므로 limit이 더 클 수 있다.
  const cap = Math.min(input.limit, max ?? Number.POSITIVE_INFINITY);
  if (!Number.isFinite(cap)) return fail;

  const out: string[] = [];
  // false면 더 볼 필요가 없다
  const push = (day: number): boolean => {
    if ((until !== null && day > until) || (horizon !== null && day >= horizon)) return false;
    if (day >= start) out.push(`${formatDays(day)}T${time}`);
    return out.length < cap;
  };
  if (cap < 1) return { ok: true, value: out };

  if (rule.freq === "weekly") {
    const anchor = start - ((weekdayOfDays(start) + 6) % 7);
    for (let w = 0; ; w += rule.interval) {
      for (const wd of rule.byDay) {
        if (!push(anchor + w * 7 + ((wd + 6) % 7))) return { ok: true, value: out };
      }
    }
  }
  const s = civilFromDays(start);
  // 100년치까지만 본다 (DB `_series_occurrences`와 같은 상한)
  for (let i = 0; i < MONTH_SCAN_LIMIT; i += 1) {
    const y = s.y + Math.floor((s.m - 1 + i) / 12);
    const mo = ((s.m - 1 + i) % 12) + 1;
    const day = monthlyDate(rule, y, mo);
    if (day !== null && !push(day)) break;
    if (
      day === null &&
      ((until !== null && daysFromCivil(y, mo, 1) > until) ||
        (horizon !== null && daysFromCivil(y, mo, 1) >= horizon))
    )
      break;
  }
  return { ok: true, value: out };
}

/** 'YYYY-MM-DD'에 달을 더한다. 없는 날은 그 달 말일로. */
export function addMonthsToDate(date: string, months: number): string {
  const n = parseDate(date);
  if (n === null) return date;
  const { y, m, d } = civilFromDays(n);
  const idx = y * 12 + (m - 1) + months;
  const ny = Math.floor(idx / 12);
  const nm = (idx % 12) + 1;
  return formatDays(daysFromCivil(ny, nm, Math.min(d, daysInMonth(ny, nm))));
}

export function addDaysToDate(date: string, days: number): string {
  const n = parseDate(date);
  return n === null ? date : formatDays(n + days);
}

function firstOfMonth(date: string, months: number): string {
  return addMonthsToDate(`${date.slice(0, 7)}-01`, months);
}

/**
 * 끝 '1년': 첫 달부터 12번째 달 말일까지. 매월 반복이면 정확히 12회
 * (1년-1일로 자르면 1/17 시작 셋째 일요일이 다음 해 1/16까지 13회가 된다).
 */
export function oneYearUntil(startDate: string): string {
  return addDaysToDate(firstOfMonth(startDate, 12), -1);
}

/** 끝 '계속': 매주는 12주, 매월은 12개월 앞까지 미리 만든다(이 날짜 전까지) */
export function continuousHorizon(rule: RecurrenceRule, fromDate: string): string {
  return rule.freq === "weekly" ? addDaysToDate(fromDate, 84) : firstOfMonth(fromDate, 12);
}

/** 끝 '올해 12월까지' */
export function yearEndUntil(startDate: string): string {
  return `${startDate.slice(0, 4)}-12-31`;
}

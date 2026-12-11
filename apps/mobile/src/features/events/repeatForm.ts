import {
  addMonthsToDate,
  expandRecurrence,
  formatRRule,
  MAX_SERIES_COUNT,
  oneYearUntil,
  parseRRule,
  yearEndUntil,
  type RecurrenceRule,
  type Weekday,
} from "@clubuptree/core";

import { weekdayOf } from "../../lib/datetime";
import type { CreateSeriesInput, UpsertEventInput } from "./api";

/** SCR-403 반복 (FR-A31, 목업 EventRepeat). 날짜·시각은 클럽 시간대 벽시계 값. */
export type RepeatFreq = "none" | "weekly" | "biweekly" | "monthly";
export type MonthlyMode = "nthWeekday" | "monthDay" | "lastWeekday" | "lastDay";
export type RepeatEnd = "year" | "yearEnd" | "until" | "forever";

export type RepeatForm = {
  freq: RepeatFreq;
  /** 매주·격주 요일 (0=일) */
  byDay: Weekday[];
  monthly: MonthlyMode;
  end: RepeatEnd;
  /** end='until'일 때 'YYYY-MM-DD' */
  untilDate: string;
};

export type RepeatError = "repeatDays" | "repeatUntil" | "repeatEmpty";

export const emptyRepeat: RepeatForm = {
  freq: "none",
  byDay: [],
  monthly: "nthWeekday",
  end: "year",
  untilDate: "",
};

const PREVIEW_ROWS = 3;

function daysInMonthOf(date: string): number {
  return new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)), 0)).getUTCDate();
}

/** 시작 날짜로 고를 수 있는 매월 규칙. 다섯째 주(29일 이후)는 'N번째 요일'을 빼고, 말일이면 '말일'을 더한다. */
export function monthlyModes(startDate: string): MonthlyMode[] {
  const day = Number(startDate.slice(8, 10));
  const modes: MonthlyMode[] = [];
  if (day <= 28) modes.push("nthWeekday");
  modes.push("monthDay", "lastWeekday");
  if (day === daysInMonthOf(startDate)) modes.push("lastDay");
  return modes;
}

/** 시작 날짜를 바꿔 고른 매월 규칙이 없어졌으면 첫 선택지로 */
export function effectiveMonthlyMode(repeat: RepeatForm, startDate: string): MonthlyMode {
  const modes = monthlyModes(startDate);
  return modes.includes(repeat.monthly) ? repeat.monthly : (modes[0] as MonthlyMode);
}

/** 반복 방식을 고르면 시작 날짜에 맞춰 기본값을 채운다 (매월의 기본 끝은 '1년', FR-A31) */
export function withFreq(repeat: RepeatForm, freq: RepeatFreq, startDate: string): RepeatForm {
  const wd = weekdayOf(startDate) as Weekday;
  const byDay = repeat.byDay.length > 0 ? repeat.byDay : [wd];
  return { ...repeat, freq, byDay, monthly: effectiveMonthlyMode(repeat, startDate) };
}

export function toggleDay(repeat: RepeatForm, day: Weekday): RepeatForm {
  const byDay = repeat.byDay.includes(day)
    ? repeat.byDay.filter((d) => d !== day)
    : [...repeat.byDay, day];
  return { ...repeat, byDay };
}

export function repeatRule(repeat: RepeatForm, startDate: string): RecurrenceRule | null {
  const wd = weekdayOf(startDate) as Weekday;
  switch (repeat.freq) {
    case "none":
      return null;
    case "weekly":
    case "biweekly":
      return {
        freq: "weekly",
        interval: repeat.freq === "weekly" ? 1 : 2,
        byDay: repeat.byDay.length > 0 ? repeat.byDay : [wd],
      };
    case "monthly": {
      const day = Number(startDate.slice(8, 10));
      const mode = effectiveMonthlyMode(repeat, startDate);
      if (mode === "nthWeekday") {
        const nth = Math.ceil(day / 7) as 1 | 2 | 3 | 4;
        return { freq: "monthly", byWeekday: { nth, weekday: wd } };
      }
      if (mode === "lastWeekday") {
        return { freq: "monthly", byWeekday: { nth: -1, weekday: wd } };
      }
      return { freq: "monthly", byMonthDay: mode === "lastDay" ? -1 : day };
    }
  }
}

/** 끝 조건 → until_date·max_count (계속이면 둘 다 없음) */
export function repeatEnd(repeat: RepeatForm, startDate: string): { untilDate: string | null } {
  switch (repeat.end) {
    case "year":
      return { untilDate: oneYearUntil(startDate) };
    case "yearEnd":
      return { untilDate: yearEndUntil(startDate) };
    case "until":
      return { untilDate: repeat.untilDate || null };
    case "forever":
      return { untilDate: null };
  }
}

export type RepeatPreview = {
  /** 'YYYY-MM-DDTHH:mm' 앞 3개 */
  first: string[];
  /** 끝이 있으면 전체 개수, 계속이면 null */
  total: number | null;
  /** 끝이 있으면 마지막 회차 */
  last: string | null;
};

/** 화면 미리보기. 서버 create_series와 같은 core 규칙으로 계산한다. */
export function repeatPreview(
  repeat: RepeatForm,
  startDate: string,
  startTime: string,
): RepeatPreview | null {
  const rule = repeatRule(repeat, startDate);
  if (!rule) return null;
  if (repeat.end === "until" && !repeat.untilDate) return null;
  const { untilDate } = repeatEnd(repeat, startDate);
  const forever = repeat.end === "forever";
  const r = expandRecurrence({
    rrule: formatRRule(rule),
    dtstart: `${startDate}T${startTime}`,
    untilDate,
    limit: forever ? PREVIEW_ROWS : MAX_SERIES_COUNT,
  });
  if (!r.ok) return null;
  return {
    first: r.value.slice(0, PREVIEW_ROWS),
    total: forever ? null : r.value.length,
    last: forever ? null : (r.value[r.value.length - 1] ?? null),
  };
}

export function validateRepeat(
  repeat: RepeatForm,
  startDate: string,
  startTime: string,
): RepeatError | null {
  if (repeat.freq === "none") return null;
  if ((repeat.freq === "weekly" || repeat.freq === "biweekly") && repeat.byDay.length === 0) {
    return "repeatDays";
  }
  if (repeat.end === "until") {
    const until = repeat.untilDate;
    // 서버 create_series: 시작 날짜 ≤ 끝 날짜 ≤ 시작 + 2년
    if (!until || until < startDate || until > addMonthsToDate(startDate, 24)) {
      return "repeatUntil";
    }
  }
  const preview = repeatPreview(repeat, startDate, startTime);
  if (!preview || preview.first.length === 0) return "repeatEmpty";
  return null;
}

function minutesBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 60_000);
}

/** 검사를 마친 단일 일정 입력 + 반복 폼 → create_series 입력 (틀은 첫 회 기준 상대 시간) */
export function buildSeriesInput(
  event: UpsertEventInput,
  repeat: RepeatForm,
  local: { startDate: string; startTime: string },
): CreateSeriesInput {
  const rule = repeatRule(repeat, local.startDate);
  if (!rule) throw new Error("repeat none");
  const { untilDate } = repeatEnd(repeat, local.startDate);
  return {
    club_id: event.club_id,
    rrule: formatRRule(rule),
    dtstart_local: `${local.startDate}T${local.startTime}:00`,
    until_date: untilDate,
    max_count: null,
    template: {
      title: event.title,
      kind: event.kind ?? "regular",
      duration_min: event.ends_at ? minutesBetween(event.starts_at, event.ends_at) : null,
      place_id: event.place_id ?? null,
      place_name: event.place_name ?? null,
      place_url: event.place_url || null,
      capacity: event.capacity ?? null,
      rsvp_deadline_offset_min: event.rsvp_deadline
        ? minutesBetween(event.rsvp_deadline, event.starts_at)
        : null,
      round_kind: event.round_kind ?? null,
      course_name: event.course_name ?? null,
      tee_offset_min: event.tee_time ? minutesBetween(event.starts_at, event.tee_time) : null,
      facilitator_ids: event.facilitator_ids ?? [],
    },
  };
}

export type RuleLabelParts =
  | { kind: "weekly"; interval: 1 | 2; days: Weekday[] }
  | { kind: "nthWeekday"; nth: 1 | 2 | 3 | 4; weekday: Weekday }
  | { kind: "lastWeekday"; weekday: Weekday }
  | { kind: "monthDay"; day: number }
  | { kind: "lastDay" };

/** 저장된 rrule → 문구 조각 (반복 일정 목록, SCR-439) */
export function ruleParts(rrule: string): RuleLabelParts | null {
  const parsed = parseRRule(rrule);
  if (!parsed.ok) return null;
  const rule = parsed.value;
  if (rule.freq === "weekly") return { kind: "weekly", interval: rule.interval, days: rule.byDay };
  if ("byWeekday" in rule) {
    const { nth, weekday } = rule.byWeekday;
    return nth === -1 ? { kind: "lastWeekday", weekday } : { kind: "nthWeekday", nth, weekday };
  }
  return rule.byMonthDay === -1 ? { kind: "lastDay" } : { kind: "monthDay", day: rule.byMonthDay };
}

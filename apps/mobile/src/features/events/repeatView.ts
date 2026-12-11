import { formatDateLabel, weekdayOf } from "../../lib/datetime";
import type { MonthlyMode, RuleLabelParts } from "./repeatForm";

export type Translate = (key: string, opts?: Record<string, unknown>) => string;

/** '셋째 일요일' · '매월 17일' · '마지막 일요일' · '말일' */
export function monthlyModeLabel(mode: MonthlyMode, startDate: string, t: Translate): string {
  const day = Number(startDate.slice(8, 10));
  const weekday = t(`events.repeat.wdl${weekdayOf(startDate)}`);
  switch (mode) {
    case "nthWeekday":
      return t("events.repeat.monthly.nthWeekday", {
        nth: t(`events.repeat.nth${Math.ceil(day / 7)}`),
        weekday,
      });
    case "monthDay":
      return t("events.repeat.monthly.monthDay", { day });
    case "lastWeekday":
      return t("events.repeat.monthly.lastWeekday", { weekday });
    case "lastDay":
      return t("events.repeat.monthly.lastDay");
  }
}

/** 반복 일정 목록의 규칙 문구 '매월 셋째 일요일' · '매주 화·목' */
export function ruleLabel(parts: RuleLabelParts, t: Translate): string {
  switch (parts.kind) {
    case "weekly":
      return t(parts.interval === 1 ? "events.repeat.rule.weekly" : "events.repeat.rule.biweekly", {
        days: parts.days.map((d) => t(`events.repeat.wd${d}`)).join(t("events.repeat.daysJoin")),
      });
    case "nthWeekday":
      return t("events.repeat.rule.nthWeekday", {
        nth: t(`events.repeat.nth${parts.nth}`),
        weekday: t(`events.repeat.wdl${parts.weekday}`),
      });
    case "lastWeekday":
      return t("events.repeat.rule.lastWeekday", {
        weekday: t(`events.repeat.wdl${parts.weekday}`),
      });
    case "monthDay":
      return t("events.repeat.rule.monthDay", { day: parts.day });
    case "lastDay":
      return t("events.repeat.rule.lastDay");
  }
}

/** '2027년 1월 17일 (일)' */
export function dateWithYear(date: string, locale: string, t: Translate): string {
  return t("events.repeat.dateWithYear", {
    year: date.slice(0, 4),
    date: formatDateLabel(date, locale),
  });
}

/** 미리보기 마지막 날 '2027년 12월 19일' (요일 없이, 목업 EventRepeat) */
export function lastDateLabel(date: string, t: Translate): string {
  return t("events.repeat.lastDate", {
    year: date.slice(0, 4),
    month: Number(date.slice(5, 7)),
    day: Number(date.slice(8, 10)),
  });
}

/** 미리보기 줄 날짜: 첫 줄과 해가 바뀌는 줄에만 연도를 붙인다 (목업 EventRepeat) */
export function previewDateLabels(dates: string[], locale: string, t: Translate): string[] {
  return dates.map((d, i) =>
    i === 0 || d.slice(0, 4) !== (dates[i - 1] ?? "").slice(0, 4)
      ? dateWithYear(d, locale, t)
      : formatDateLabel(d, locale),
  );
}

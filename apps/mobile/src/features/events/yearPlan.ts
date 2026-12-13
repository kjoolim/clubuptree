// SCR-439a 연간 일정표 (FR-A33, 목업 YearPlan): 회차 줄·고친 내용(draft)·한 번에 저장할 목록·공유 글/카드.
// 입력·표시는 사용자 타임존, 저장은 UTC ISO (AGENTS.md 규칙 7).

import { utcToZoned, weekdayOf, zonedToUtc } from "../../lib/datetime";
import type { ListCardModel } from "../share/listCard";
import type { PlanEdit, PlanItem, SeriesPlan } from "./planApi";
import { ruleParts } from "./repeatForm";
import { ruleLabel, type Translate } from "./repeatView";

export type PlanPlace = { id: string | null; name: string | null; url: string | null };

/** 한 회차에서 고친 것. 키가 없으면 그대로 */
export type RowDraft = {
  date?: string;
  time?: string;
  place?: PlanPlace;
  /** 'HH:mm' 또는 null(미정) */
  tee?: string | null;
  cancel?: true;
};

export type PlanDraft = Record<string, RowDraft>;

export type PlanRow = {
  id: string;
  index: number;
  date: string;
  time: string;
  place: PlanPlace;
  tee: string | null;
  cancelled: boolean;
  /** 저장 전 고친 회차 (목업 YearPlan "변경") */
  changed: boolean;
  /** 지난·취소·기록 있는 회차는 고칠 수 없다 (FR-A32 기록 보호) */
  editable: boolean;
  hasRecords: boolean;
};

function original(item: PlanItem, tz: string) {
  const start = utcToZoned(item.starts_at, tz);
  return {
    date: start.date,
    time: start.time,
    place: { id: item.place_id, name: item.place_name, url: item.place_url },
    tee: item.tee_time ? utcToZoned(item.tee_time, tz).time : null,
  };
}

/** 시작을 옮기면 티오프도 같은 만큼 옮겨진다 (서버 _event_apply_patch와 같은 규칙) */
function shiftedTee(item: PlanItem, date: string, time: string, tz: string): string | null {
  if (!item.tee_time) return null;
  const from = new Date(item.starts_at).getTime();
  const to = zonedToUtc(date, time, tz)?.getTime() ?? from;
  return utcToZoned(new Date(new Date(item.tee_time).getTime() + (to - from)), tz).time;
}

function samePlace(a: PlanPlace, b: PlanPlace) {
  return a.id === b.id && (a.id !== null || (a.name === b.name && a.url === b.url));
}

/** 원래 값과 같은 항목은 지운다. 남는 게 없으면 null */
export function normalizeRowDraft(item: PlanItem, next: RowDraft, tz: string): RowDraft | null {
  if (next.cancel) return { cancel: true };
  const o = original(item, tz);
  const out: RowDraft = {};
  const date = next.date ?? o.date;
  const time = next.time ?? o.time;
  if (date !== o.date) out.date = date;
  if (time !== o.time) out.time = time;
  if (next.place && !samePlace(next.place, o.place)) out.place = next.place;
  if (next.tee !== undefined && next.tee !== shiftedTee(item, date, time, tz)) out.tee = next.tee;
  return Object.keys(out).length ? out : null;
}

export function withRowDraft(
  plan: SeriesPlan,
  draft: PlanDraft,
  eventId: string,
  next: RowDraft | null,
  tz: string,
): PlanDraft {
  const item = plan.items.find((i) => i.event_id === eventId);
  const { [eventId]: _drop, ...rest } = draft;
  if (!item || !next) return rest;
  const row = normalizeRowDraft(item, next, tz);
  return row ? { ...rest, [eventId]: row } : rest;
}

export function planRows(plan: SeriesPlan, draft: PlanDraft, now: Date, tz: string): PlanRow[] {
  return plan.items.map((item) => {
    const o = original(item, tz);
    const d = draft[item.event_id] ?? {};
    const date = d.date ?? o.date;
    const time = d.time ?? o.time;
    return {
      id: item.event_id,
      index: item.series_index,
      date,
      time,
      place: d.place ?? o.place,
      tee: d.tee !== undefined ? d.tee : shiftedTee(item, date, time, tz),
      cancelled: item.cancelled || d.cancel === true,
      changed: Object.keys(d).length > 0,
      editable: !item.cancelled && !item.has_records && new Date(item.starts_at) > now,
      hasRecords: item.has_records,
    };
  });
}

/** 한 번에 저장할 목록 (update_series_plan items) */
export function planEdits(plan: SeriesPlan, draft: PlanDraft, tz: string): PlanEdit[] {
  const out: PlanEdit[] = [];
  for (const item of plan.items) {
    const d = draft[item.event_id];
    if (!d) continue;
    if (d.cancel) {
      out.push({ event_id: item.event_id, cancel: true });
      continue;
    }
    const o = original(item, tz);
    const date = d.date ?? o.date;
    const time = d.time ?? o.time;
    const edit: PlanEdit = { event_id: item.event_id };
    if (d.date !== undefined || d.time !== undefined) {
      const at = zonedToUtc(date, time, tz);
      if (at) edit.starts_at = at.toISOString();
    }
    if (d.place) {
      edit.place_id = d.place.id;
      edit.place_name = d.place.id ? null : d.place.name;
      edit.place_url = d.place.id ? null : d.place.url;
    }
    if (d.tee !== undefined) {
      const tee = d.tee ? zonedToUtc(date, d.tee, tz) : null;
      edit.tee_time = tee ? tee.toISOString() : null;
    }
    out.push(edit);
  }
  return out;
}

/**
 * 목업 "9~12월 4회 · 솔빛CC ›": 마지막으로 바뀐 회차 뒤에 장소가 같은 회차가 3개 이상 남으면 한 줄로 접는다.
 * 앞의 3줄은 늘 보인다. 반환값은 접기 시작하는 줄 번호.
 */
export function collapseFrom(rows: PlanRow[], items: PlanItem[]): number | null {
  const notable = (r: PlanRow, i: number) =>
    r.changed || r.cancelled || (items[i]?.overridden.length ?? 0) > 0;
  let last = -1;
  rows.forEach((r, i) => {
    if (notable(r, i)) last = i;
  });
  const from = Math.max(last + 1, 3);
  const tail = rows.slice(from);
  if (tail.length < 3) return null;
  const first = tail[0]!.place;
  return tail.every((r) => samePlace(r.place, first)) ? from : null;
}

export function shortDate(date: string, t: Translate) {
  const [, m = "1", d = "1"] = date.split("-");
  return t("events.plan.shortDate", { month: Number(m), day: Number(d) });
}

export function dayLabel(date: string, t: Translate) {
  return t("events.plan.dayLabel", {
    date: shortDate(date, t),
    weekday: t(`events.repeat.wd${weekdayOf(date)}`),
  });
}

export function monthOf(date: string) {
  return Number(date.split("-")[1] ?? 1);
}

/** 오른쪽 칸: 골프는 티오프(없으면 미정), 그 밖은 시작 시각 */
export function rowTime(row: PlanRow, isGolf: boolean, t: Translate) {
  if (row.cancelled) return t("events.plan.offShort");
  if (isGolf) return row.tee ?? t("events.plan.teeUnknown");
  return row.time;
}

export function rowPlace(row: PlanRow, t: Translate) {
  if (row.cancelled) return t("events.plan.off");
  return row.place.name ?? t("events.plan.noPlace");
}

/** 시리즈 시작 연도 (dtstart_local) */
export function planYear(plan: SeriesPlan) {
  return Number(plan.series.dtstart_local.slice(0, 4));
}

/**
 * 시리즈 기간 연도 표시. 한 해면 '2030', 해를 넘기면 '2026~2027' (SCR-439a).
 * until_date가 있으면 그 해, 없으면 마지막 회차(클럽 tz) 기준.
 */
export function planYearLabel(plan: SeriesPlan): string {
  const start = planYear(plan);
  let end = start;
  if (plan.series.until_date) {
    end = Number(plan.series.until_date.slice(0, 4));
  } else if (plan.items.length > 0) {
    const last = plan.items[plan.items.length - 1]!;
    end = Number(utcToZoned(last.starts_at, plan.series.tz).date.slice(0, 4));
  }
  if (!Number.isFinite(end) || end < start) end = start;
  return end === start ? String(start) : `${start}~${end}`;
}

export function planTitle(plan: SeriesPlan, t: Translate) {
  const years = planYearLabel(plan);
  const label = plan.series.season_label
    ? plan.series.season_label.replace(/^\d{4}(?:~\d{4})?/, years)
    : `${years} ${plan.series.title}`;
  return t("events.plan.title", { label });
}

/** "매월 셋째 일요일 · 기본 솔빛CC · 12회" */
export function planSummary(plan: SeriesPlan, t: Translate) {
  const parts = ruleParts(plan.series.rrule);
  return [
    parts ? ruleLabel(parts, t) : plan.series.rrule,
    plan.series.place_name ? t("events.plan.basePlace", { name: plan.series.place_name }) : null,
    t("events.plan.count", { count: plan.items.length }),
  ]
    .filter(Boolean)
    .join(" · ");
}

/** 다음 해로 가져갈 '달별로 바꾼 장소' (copy_series_next_year carry_month_places) */
export function carriedPlaces(plan: SeriesPlan, tz: string, t: Translate): string[] {
  const seen = new Set<number>();
  const out: string[] = [];
  for (const item of plan.items) {
    if (item.cancelled || !item.overridden.includes("place") || !item.place_name) continue;
    const date = utcToZoned(item.starts_at, tz).date;
    const month = monthOf(date);
    if (seen.has(month)) continue;
    seen.add(month);
    out.push(t("events.plan.carryItem", { month, name: item.place_name }));
  }
  return out;
}

export function planShareText(
  plan: SeriesPlan,
  rows: PlanRow[],
  isGolf: boolean,
  t: Translate,
): string {
  return [
    planTitle(plan, t),
    planSummary(plan, t),
    "",
    ...rows.map((r) =>
      r.cancelled
        ? `${dayLabel(r.date, t)} ${t("events.plan.off")}`
        : `${dayLabel(r.date, t)} ${rowPlace(r, t)} ${rowTime(r, isGolf, t)}`,
    ),
  ].join("\n");
}

export function planCardModel(
  plan: SeriesPlan,
  rows: PlanRow[],
  isGolf: boolean,
  clubName: string,
  t: Translate,
): ListCardModel {
  return {
    clubName,
    title: planTitle(plan, t),
    subtitle: planSummary(plan, t),
    sections: [
      {
        heading: t("events.plan.cardHeading"),
        rows: rows.map((r) => ({
          name: dayLabel(r.date, t),
          meta: rowPlace(r, t),
          value: rowTime(r, isGolf, t),
        })),
      },
    ],
    footer: t("events.plan.cardFooter"),
  };
}

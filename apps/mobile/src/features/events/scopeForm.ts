import type { ScopeEvent, SeriesPatch, SeriesScope, UpsertEventInput } from "./api";
import type { EventForm } from "./eventForm";

/** 수정 전·후 (폼과 저장용 입력). 날짜·시각은 폼(사용자 시간대) 값으로 비교한다 */
export type EditSnapshot = { form: EventForm; input: UpsertEventInput };

function minutesBetween(from: string | null | undefined, to: string | null | undefined) {
  if (!from || !to) return null;
  return Math.round((new Date(to).getTime() - new Date(from).getTime()) / 60_000);
}

function sameSet(a: string[] = [], b: string[] = []) {
  return a.length === b.length && a.every((x) => b.includes(x));
}

/** update_series patch: 바뀐 항목만 (FR-A32, 05_API update_series) */
export function seriesPatchFrom(before: EditSnapshot, after: EditSnapshot): SeriesPatch {
  const a = before.input;
  const b = after.input;
  const patch: SeriesPatch = {};
  if (a.title.trim() !== b.title.trim()) patch.title = b.title.trim();
  if (
    (a.place_id ?? null) !== (b.place_id ?? null) ||
    (a.place_name ?? "") !== (b.place_name ?? "") ||
    (a.place_url ?? "") !== (b.place_url ?? "")
  ) {
    patch.place_id = b.place_id ?? null;
    patch.place_name = b.place_name?.trim() || null;
    patch.place_url = b.place_url?.trim() || null;
  }
  if (before.form.startDate !== after.form.startDate) patch.date = after.form.startDate;
  if (before.form.startTime !== after.form.startTime) patch.time = after.form.startTime;
  const durA = minutesBetween(a.starts_at, a.ends_at);
  const durB = minutesBetween(b.starts_at, b.ends_at);
  if (durA !== durB) patch.duration_min = durB;
  if ((a.capacity ?? null) !== (b.capacity ?? null)) patch.capacity = b.capacity ?? null;
  const dlA = minutesBetween(a.rsvp_deadline, a.starts_at);
  const dlB = minutesBetween(b.rsvp_deadline, b.starts_at);
  if (dlA !== dlB) patch.rsvp_deadline_offset_min = dlB;
  if ((a.round_kind ?? null) !== (b.round_kind ?? null)) patch.round_kind = b.round_kind ?? null;
  if ((a.course_name ?? "") !== (b.course_name ?? ""))
    patch.course_name = b.course_name?.trim() || null;
  const teeA = minutesBetween(a.starts_at, a.tee_time);
  const teeB = minutesBetween(b.starts_at, b.tee_time);
  if (teeA !== teeB) patch.tee_offset_min = teeB;
  if (!sameSet(a.facilitator_ids, b.facilitator_ids))
    patch.facilitator_ids = b.facilitator_ids ?? [];
  return patch;
}

export function isEmptyPatch(patch: SeriesPatch) {
  return Object.keys(patch).length === 0;
}

/** 진행자만 바뀌면 시리즈 범위 시트·locked skip 없이 이 일정 upsert로 저장한다 */
export function isFacilitatorsOnlyPatch(patch: SeriesPatch) {
  const keys = Object.keys(patch);
  return keys.length === 1 && keys[0] === "facilitator_ids";
}

/** 날짜를 옮기는 건 '이 일정만' (회차 날짜는 규칙이 정한다) */
export function allowedScopes(patch: SeriesPatch): SeriesScope[] {
  return patch.date !== undefined ? ["this"] : ["this", "following", "all"];
}

export type ScopeCounts = {
  /** 바뀌는 일정 수 */
  count: number;
  /** '이후'·'모든'에서 그대로 두는 따로 고친 일정 */
  kept: number;
  /** 알림 받을 참석 응답자 수 */
  notify: number;
};

/** SCR-403a 숫자. 지난 일정·취소된 일정은 events에 들어오지 않는다(listScopeEvents) */
export function scopeCounts(
  events: ScopeEvent[],
  pivotId: string,
  scope: SeriesScope | "cancelFollowing",
): ScopeCounts {
  const pivot = events.find((e) => e.id === pivotId);
  const inScope = events.filter((e) => {
    if (scope === "this") return e.id === pivotId;
    if (scope === "all") return true;
    return pivot ? e.seriesIndex >= pivot.seriesIndex : false;
  });
  const keepOverridden = scope === "following" || scope === "all";
  const changed = keepOverridden ? inScope.filter((e) => !e.overridden) : inScope;
  return {
    count: changed.length,
    kept: inScope.length - changed.length,
    notify: new Set(changed.flatMap((e) => e.responders)).size,
  };
}

export type ChangeItem =
  | { kind: "place" | "time" | "date" | "capacity"; from: string; to: string }
  | { kind: "title" | "duration" | "deadline" | "round" | "tee" | "facilitators" };

/** '바뀐 것: 장소 솔빛CC → 하늘숲CC' (목업 EventScope) */
export function changeItems(
  before: EditSnapshot,
  after: EditSnapshot,
  patch: SeriesPatch,
): ChangeItem[] {
  const items: ChangeItem[] = [];
  if (patch.title !== undefined) items.push({ kind: "title" });
  if ("place_name" in patch || "place_id" in patch) {
    items.push({
      kind: "place",
      from: before.input.place_name?.trim() ?? "",
      to: after.input.place_name?.trim() ?? "",
    });
  }
  if (patch.date !== undefined) {
    items.push({ kind: "date", from: before.form.startDate, to: after.form.startDate });
  }
  if (patch.time !== undefined) {
    items.push({ kind: "time", from: before.form.startTime, to: after.form.startTime });
  }
  if ("duration_min" in patch) items.push({ kind: "duration" });
  if ("capacity" in patch) {
    items.push({
      kind: "capacity",
      from: before.input.capacity ? String(before.input.capacity) : "",
      to: after.input.capacity ? String(after.input.capacity) : "",
    });
  }
  // '전날 오후 6시' 같은 마감은 시작 시각을 따라 오프셋만 바뀐다 → 따로 바뀐 것으로 보이지 않는다
  const deadlineFollowsTime =
    patch.time !== undefined &&
    before.form.deadlinePreset === after.form.deadlinePreset &&
    after.form.deadlinePreset !== "custom";
  if ("rsvp_deadline_offset_min" in patch && !deadlineFollowsTime) items.push({ kind: "deadline" });
  if ("round_kind" in patch || "course_name" in patch) items.push({ kind: "round" });
  if ("tee_offset_min" in patch) items.push({ kind: "tee" });
  if (patch.facilitator_ids !== undefined) items.push({ kind: "facilitators" });
  return items;
}

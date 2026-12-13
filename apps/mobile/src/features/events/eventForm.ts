import {
  addDays,
  addMinutesSameDay,
  isDate,
  isTime,
  utcToZoned,
  zonedToUtc,
} from '../../lib/datetime';
import type { EditableEvent, EventKind, UpsertEventInput } from './api';
import { emptyRepeat, withFreq, type RepeatForm } from './repeatForm';

export type DeadlinePreset = 'dayBefore18' | 'sameDay09' | 'custom';

/** SCR-403 입력값. 날짜 'YYYY-MM-DD'·시각 'HH:mm'은 사용자 타임존 기준이고 저장할 때 UTC로 바꾼다. */
export type EventForm = {
  kind: EventKind;
  title: string;
  startDate: string;
  startTime: string;
  /** 시작일 기준, 비우면 종료 없음 */
  endTime: string;
  deadlinePreset: DeadlinePreset;
  /** custom일 때만. 둘 다 비우면 마감 없음 */
  deadlineDate: string;
  deadlineTime: string;
  /** 고른 저장 장소(FR-A30). null이면 직접 입력 */
  placeId: string | null;
  placeName: string;
  placeUrl: string;
  capacity: string;
  /** 반복 (FR-A31). 새 일정만 */
  repeat: RepeatForm;
  roundKind: 'screen' | 'field' | null;
  courseName: string;
  /** 시작일 기준 첫 티타임 */
  teeTime: string;
  facilitatorIds: string[];
};

export type EventFormError =
  | 'title'
  | 'start'
  | 'endTime'
  | 'deadline'
  | 'deadlinePast'
  | 'placeUrl'
  | 'capacity'
  | 'teeTime';

/** 기본 진행 시간 3시간 (리뷰 #69) */
const DEFAULT_DURATION_MIN = 180;

export function emptyForm(now: Date, timeZone: string): EventForm {
  const nextHour = new Date(Math.floor(now.getTime() / 3_600_000) * 3_600_000 + 3_600_000);
  const start = utcToZoned(nextHour, timeZone);
  return {
    kind: 'regular',
    title: '',
    startDate: start.date,
    startTime: start.time,
    endTime: addMinutesSameDay(start.time, DEFAULT_DURATION_MIN) ?? '',
    deadlinePreset: 'dayBefore18',
    deadlineDate: '',
    deadlineTime: '',
    placeId: null,
    placeName: '',
    placeUrl: '',
    capacity: '16',
    repeat: emptyRepeat,
    roundKind: null,
    courseName: '',
    teeTime: start.time,
    facilitatorIds: [],
  };
}

/** 시작 시각을 바꿀 때, 기본값을 그대로 둔 끝·티타임도 함께 옮긴다 */
export function withStartTime(form: EventForm, startTime: string): EventForm {
  const followsEnd = form.endTime === (addMinutesSameDay(form.startTime, DEFAULT_DURATION_MIN) ?? '');
  const followsTee = form.teeTime === form.startTime;
  return {
    ...form,
    startTime,
    endTime: followsEnd ? (addMinutesSameDay(startTime, DEFAULT_DURATION_MIN) ?? '') : form.endTime,
    teeTime: followsTee ? startTime : form.teeTime,
  };
}

function presetDeadline(preset: DeadlinePreset, startDate: string) {
  if (preset === 'dayBefore18') return { date: addDays(startDate, -1), time: '18:00' };
  if (preset === 'sameDay09') return { date: startDate, time: '09:00' };
  return null;
}

export function formFromEvent(ev: EditableEvent, timeZone: string): EventForm {
  const start = utcToZoned(ev.starts_at, timeZone);
  let deadlinePreset: DeadlinePreset = 'custom';
  let deadline = { date: '', time: '' };
  if (ev.rsvp_deadline) {
    deadline = utcToZoned(ev.rsvp_deadline, timeZone);
    for (const p of ['dayBefore18', 'sameDay09'] as const) {
      const d = presetDeadline(p, start.date);
      if (d && d.date === deadline.date && d.time === deadline.time) deadlinePreset = p;
    }
  }
  return {
    kind: ev.kind,
    title: ev.title,
    startDate: start.date,
    startTime: start.time,
    endTime: ev.ends_at ? utcToZoned(ev.ends_at, timeZone).time : '',
    deadlinePreset,
    deadlineDate: deadlinePreset === 'custom' ? deadline.date : '',
    deadlineTime: deadlinePreset === 'custom' ? deadline.time : '',
    placeId: ev.place_id,
    placeName: ev.place_name ?? '',
    placeUrl: ev.place_url ?? '',
    capacity: ev.capacity != null ? String(ev.capacity) : '',
    repeat: emptyRepeat,
    roundKind: ev.round_kind,
    courseName: ev.course_name ?? '',
    teeTime: ev.tee_time ? utcToZoned(ev.tee_time, timeZone).time : '',
    facilitatorIds: ev.facilitator_ids,
  };
}

/** 폼 → upsert_event 입력. 서버(0054 upsert_event)와 같은 규칙으로 먼저 검사한다. */
export function buildEventInput(
  form: EventForm,
  opts: { clubId: string; sport: 'golf' | 'jokgu' | 'badminton'; timeZone: string; now: Date; id?: string },
): { ok: true; input: UpsertEventInput } | { ok: false; error: EventFormError } {
  const { timeZone } = opts;
  const title = form.title.trim();
  if (title.length < 1 || title.length > 80) return { ok: false, error: 'title' };
  const starts = zonedToUtc(form.startDate, form.startTime, timeZone);
  if (!starts) return { ok: false, error: 'start' };

  let ends: Date | null = null;
  if (form.endTime) {
    ends = zonedToUtc(form.startDate, form.endTime, timeZone);
    if (!ends || ends <= starts) return { ok: false, error: 'endTime' };
  }

  let deadline: Date | null = null;
  const preset = presetDeadline(form.deadlinePreset, form.startDate);
  if (preset) {
    deadline = zonedToUtc(preset.date, preset.time, timeZone);
  } else if (form.deadlineDate || form.deadlineTime) {
    if (!isDate(form.deadlineDate) || !isTime(form.deadlineTime)) return { ok: false, error: 'deadline' };
    deadline = zonedToUtc(form.deadlineDate, form.deadlineTime, timeZone);
  }
  if (deadline && deadline > starts) return { ok: false, error: 'deadline' };
  // 지난 마감으로 만들면 회원이 바로 응답할 수 없다(rsvp RPC가 RSVP_CLOSED)
  if (!opts.id && deadline && deadline <= opts.now) return { ok: false, error: 'deadlinePast' };

  const placeUrl = form.placeUrl.trim();
  if (placeUrl && !/^https?:\/\/\S+$/i.test(placeUrl)) return { ok: false, error: 'placeUrl' };

  let capacity: number | null = null;
  if (form.capacity.trim()) {
    capacity = Number(form.capacity.trim());
    if (!Number.isInteger(capacity) || capacity < 1) return { ok: false, error: 'capacity' };
  }

  const golf = opts.sport === 'golf';
  let tee: Date | null = null;
  if (golf && form.teeTime) {
    tee = zonedToUtc(form.startDate, form.teeTime, timeZone);
    if (!tee) return { ok: false, error: 'teeTime' };
  }

  return {
    ok: true,
    input: {
      ...(opts.id ? { id: opts.id } : {}),
      club_id: opts.clubId,
      kind: form.kind,
      title,
      starts_at: starts.toISOString(),
      ends_at: ends?.toISOString() ?? null,
      rsvp_deadline: deadline?.toISOString() ?? null,
      place_id: form.placeId,
      place_name: form.placeName.trim() || null,
      place_url: placeUrl || null,
      capacity,
      round_kind: golf ? form.roundKind : null,
      course_name: golf ? form.courseName.trim() || null : null,
      tee_time: tee?.toISOString() ?? null,
      facilitator_ids: form.facilitatorIds,
    },
  };
}

/** 월례회를 고르면 반복 기본값을 매월·1년(EventRepeat 목업)으로 (FR-A31) */
export function withKind(form: EventForm, kind: EventKind): EventForm {
  if (kind !== 'tournament' || form.repeat.freq !== 'none') return { ...form, kind };
  return {
    ...form,
    kind,
    repeat: withFreq({ ...emptyRepeat, end: 'year' }, 'monthly', form.startDate),
  };
}

/** 저장 장소 칩을 고르면 이름·링크를 그 장소로, '다른 장소'면 직접 입력 칸을 비운다.
 * 골프장이 연결된 장소면 코스 이름(course_labels)도 비어 있을 때 채운다 (FR-B28). */
export function withPlace(
  form: EventForm,
  place: {
    id: string;
    name: string;
    map_url: string | null;
    course_labels?: string[] | null;
    golf_venue_id?: string | null;
  } | null,
): EventForm {
  if (!place) return { ...form, placeId: null, placeName: '', placeUrl: '' };
  const next: EventForm = {
    ...form,
    placeId: place.id,
    placeName: place.name,
    placeUrl: place.map_url ?? '',
  };
  const labels = (place.course_labels ?? []).map((c) => c.trim()).filter(Boolean);
  if (!form.courseName.trim() && labels.length > 0) {
    const courses = labels.length >= 2 ? `${labels[0]}/${labels[1]}` : labels[0]!;
    next.courseName = `${place.name} · ${courses}`.slice(0, 80);
  }
  if (place.golf_venue_id && !form.roundKind) next.roundKind = 'field';
  return next;
}

/**
 * 골프장 고르기(SCR-438a) 결과를 일정에 넣는다: 코스 이름 복사본·라운드 종류.
 * 저장 장소를 안 골랐고 장소 이름이 비어 있으면 골프장 이름·지도 링크도 채운다 (FR-B28 ④)
 */
export function withGolfVenue(
  form: EventForm,
  venue: { kind: 'screen' | 'field'; name: string; mapUrl: string },
  courseLabel: string,
): EventForm {
  const next: EventForm = { ...form, courseName: courseLabel.slice(0, 80), roundKind: venue.kind };
  if (form.placeId === null && !form.placeName.trim()) {
    next.placeName = venue.name;
    if (!form.placeUrl.trim()) next.placeUrl = venue.mapUrl;
  }
  return next;
}

/** 저장 후 다음 행동 (감사 2.2: 월례회 → 조편성) */
export function nextActionAfterSave(
  kind: EventKind,
  sport: 'golf' | 'jokgu' | 'badminton',
): 'groups' | 'teams' | null {
  if (kind === 'social') return null;
  return sport === 'golf' ? 'groups' : 'teams';
}

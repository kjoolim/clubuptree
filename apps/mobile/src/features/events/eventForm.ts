import type { EditableEvent, EventKind, UpsertEventInput } from './api';

/** SCR-403 입력값. 날짜·시각은 기기 로컬 문자열로 받고 저장할 때 UTC ISO로 바꾼다. */
export type EventForm = {
  kind: EventKind;
  title: string;
  /** YYYY-MM-DDTHH:mm */
  starts: string;
  /** HH:mm, 시작일 기준 */
  endsTime: string;
  /** YYYY-MM-DDTHH:mm, 비우면 마감 없음 */
  deadline: string;
  placeName: string;
  placeUrl: string;
  capacity: string;
  weekly: boolean;
  roundKind: 'screen' | 'field' | null;
  courseName: string;
  /** HH:mm, 시작일 기준 */
  teeTime: string;
  facilitatorIds: string[];
};

export type EventFormError =
  | 'title'
  | 'starts'
  | 'endsTime'
  | 'deadline'
  | 'placeUrl'
  | 'capacity'
  | 'teeTime';

const pad = (n: number) => String(n).padStart(2, '0');

export function toLocalDateTime(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function toLocalTime(d: Date) {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function parseLocalDateTime(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** 시작일의 HH:mm 시각 */
export function atTimeOfDay(day: Date, hhmm: string): Date | null {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  const d = new Date(day);
  d.setHours(h, min, 0, 0);
  return d;
}

export function emptyForm(now: Date): EventForm {
  const start = new Date(now);
  start.setMinutes(0, 0, 0);
  start.setHours(start.getHours() + 1);
  const end = new Date(start.getTime() + 2 * 60 * 60 * 1000);
  return {
    kind: 'regular',
    title: '',
    starts: toLocalDateTime(start),
    endsTime: end.getDate() === start.getDate() ? toLocalTime(end) : '',
    deadline: '',
    placeName: '',
    placeUrl: '',
    capacity: '16',
    weekly: false,
    roundKind: null,
    courseName: '',
    teeTime: '',
    facilitatorIds: [],
  };
}

export function formFromEvent(ev: EditableEvent): EventForm {
  const starts = new Date(ev.starts_at);
  return {
    kind: ev.kind,
    title: ev.title,
    starts: toLocalDateTime(starts),
    endsTime: ev.ends_at ? toLocalTime(new Date(ev.ends_at)) : '',
    deadline: ev.rsvp_deadline ? toLocalDateTime(new Date(ev.rsvp_deadline)) : '',
    placeName: ev.place_name ?? '',
    placeUrl: ev.place_url ?? '',
    capacity: ev.capacity != null ? String(ev.capacity) : '',
    weekly: false,
    roundKind: ev.round_kind,
    courseName: ev.course_name ?? '',
    teeTime: ev.tee_time ? toLocalTime(new Date(ev.tee_time)) : '',
    facilitatorIds: ev.facilitator_ids,
  };
}

const BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

/** 폼 → upsert_event 입력. 서버(0054 upsert_event)와 같은 규칙으로 먼저 검사한다. */
export function buildEventInput(
  form: EventForm,
  opts: { clubId: string; sport: 'golf' | 'jokgu'; id?: string },
): { ok: true; input: UpsertEventInput } | { ok: false; error: EventFormError } {
  const title = form.title.trim();
  if (title.length < 1 || title.length > 80) return { ok: false, error: 'title' };
  const starts = parseLocalDateTime(form.starts);
  if (!starts) return { ok: false, error: 'starts' };

  let ends: Date | null = null;
  if (form.endsTime.trim()) {
    ends = atTimeOfDay(starts, form.endsTime.trim());
    if (!ends || ends <= starts) return { ok: false, error: 'endsTime' };
  }

  let deadline: Date | null = null;
  if (form.deadline.trim()) {
    deadline = parseLocalDateTime(form.deadline.trim());
    if (!deadline || deadline > starts) return { ok: false, error: 'deadline' };
  }

  const placeUrl = form.placeUrl.trim();
  if (placeUrl && !/^https?:\/\/\S+$/i.test(placeUrl)) return { ok: false, error: 'placeUrl' };

  let capacity: number | null = null;
  if (form.capacity.trim()) {
    capacity = Number(form.capacity.trim());
    if (!Number.isInteger(capacity) || capacity < 1) return { ok: false, error: 'capacity' };
  }

  const golf = opts.sport === 'golf';
  let tee: Date | null = null;
  if (golf && form.teeTime.trim()) {
    tee = atTimeOfDay(starts, form.teeTime.trim());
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
      place_name: form.placeName.trim() || null,
      place_url: placeUrl || null,
      capacity,
      recurrence:
        !opts.id && form.weekly ? `FREQ=WEEKLY;BYDAY=${BYDAY[starts.getDay()]}` : null,
      round_kind: golf ? form.roundKind : null,
      course_name: golf ? form.courseName.trim() || null : null,
      tee_time: tee?.toISOString() ?? null,
      facilitator_ids: form.facilitatorIds,
    },
  };
}

/** 저장 후 다음 행동 (감사 2.2: 월례회 → 조편성) */
export function nextActionAfterSave(
  kind: EventKind,
  sport: 'golf' | 'jokgu',
): 'groups' | 'teams' | null {
  if (kind === 'social') return null;
  return sport === 'golf' ? 'groups' : 'teams';
}

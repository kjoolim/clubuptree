import { z } from 'zod';

import { getSupabase } from '../../lib/supabase/client';

const iso = z.string().min(1);
export const eventKinds = ['regular', 'tournament', 'social'] as const;
export type EventKind = (typeof eventKinds)[number];

const upsertInput = z.object({
  id: z.string().uuid().optional(),
  club_id: z.string().uuid(),
  title: z.string().trim().min(1).max(80),
  starts_at: iso,
  ends_at: iso.optional().nullable(),
  place_id: z.string().uuid().optional().nullable(),
  place_name: z.string().trim().max(80).optional().nullable(),
  place_url: z
    .string()
    .trim()
    .regex(/^https?:\/\//i)
    .optional()
    .nullable()
    .or(z.literal('')),
  capacity: z.number().int().positive().optional().nullable(),
  rsvp_deadline: iso.optional().nullable(),
  recurrence: z.string().optional().nullable(),
  kind: z.enum(eventKinds).optional(),
  round_kind: z.enum(['screen', 'field']).optional().nullable(),
  course_name: z.string().trim().max(80).optional().nullable(),
  tee_time: iso.optional().nullable(),
  facilitator_ids: z.array(z.string().uuid()).optional(),
});

export type UpsertEventInput = z.infer<typeof upsertInput>;

export async function upsertEvent(input: UpsertEventInput): Promise<string> {
  const body = upsertInput.parse(input);
  const { data, error } = await getSupabase().rpc('upsert_event', {
    p_event: {
      ...body,
      place_url: body.place_url || null,
    },
  });
  if (error) throw error;
  return z.string().uuid().parse(data);
}

const createSeriesInput = z.object({
  club_id: z.string().uuid(),
  rrule: z.string().min(1),
  dtstart_local: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/),
  until_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  max_count: z.number().int().min(1).max(200).nullable(),
  template: z.object({
    title: z.string().trim().min(1).max(80),
    kind: z.enum(eventKinds),
    duration_min: z.number().int().positive().nullable(),
    place_id: z.string().uuid().nullable(),
    place_name: z.string().trim().max(80).nullable(),
    place_url: z.string().regex(/^https?:\/\//i).nullable(),
    capacity: z.number().int().positive().nullable(),
    rsvp_deadline_offset_min: z.number().int().min(0).nullable(),
    round_kind: z.enum(['screen', 'field']).nullable(),
    course_name: z.string().trim().max(80).nullable(),
    tee_offset_min: z.number().int().nullable(),
    facilitator_ids: z.array(z.string().uuid()),
  }),
});

export type CreateSeriesInput = z.infer<typeof createSeriesInput>;

const createSeriesResult = z.object({
  series_id: z.string().uuid(),
  event_ids: z.array(z.string().uuid()).min(1),
});

/** 반복 일정 만들기 (FR-A31, 05_API create_series) */
export async function createSeries(
  input: CreateSeriesInput,
): Promise<z.infer<typeof createSeriesResult>> {
  const body = createSeriesInput.parse(input);
  const { data, error } = await getSupabase().rpc('create_series', { p_series: body });
  if (error) throw error;
  return createSeriesResult.parse(data);
}

const seriesRow = z.object({
  id: z.string().uuid(),
  rrule: z.string(),
  dtstart_local: z.string(),
  until_date: z.string().nullable(),
  max_count: z.number().nullable(),
  template: z.object({ title: z.string() }).passthrough(),
});

export type SeriesSummary = {
  id: string;
  title: string;
  rrule: string;
  /** 'HH:mm' 클럽 시간대 */
  time: string;
  /** 끝이 없으면 계속 이어 만든다 */
  continuous: boolean;
  nextAt: string | null;
  /** [끝내기]는 이 회차부터 이후 일정 모두 취소 (FR-A32 ⑥) */
  nextEventId: string | null;
  /** 앞으로 남은 회차 (계속이면 지금 만들어 둔 것만) */
  remaining: number;
};

/** SCR-439 반복 일정 목록: 끝내지 않은 시리즈와 다음 날짜·남은 횟수 (RLS 회원 읽기) */
export async function listSeries(clubId: string, now: Date): Promise<SeriesSummary[]> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('event_series')
    .select('id, rrule, dtstart_local, until_date, max_count, template')
    .eq('club_id', clubId)
    .is('ended_at', null)
    .order('created_at', { ascending: false });
  if (error) throw error;
  const rows = z.array(seriesRow).parse(data ?? []);
  if (rows.length === 0) return [];
  const upcoming = await supabase
    .from('events')
    .select('id, series_id, starts_at')
    .is('cancelled_at', null)
    .in(
      'series_id',
      rows.map((r) => r.id),
    )
    .gte('starts_at', now.toISOString())
    .order('starts_at', { ascending: true });
  if (upcoming.error) throw upcoming.error;
  const events = z
    .array(z.object({ id: z.string().uuid(), series_id: z.string().uuid(), starts_at: z.string() }))
    .parse(upcoming.data ?? []);
  return rows.map((r) => {
    const mine = events.filter((e) => e.series_id === r.id);
    return {
      id: r.id,
      title: r.template.title,
      rrule: r.rrule,
      time: r.dtstart_local.slice(11, 16),
      continuous: r.until_date === null && r.max_count === null,
      nextAt: mine[0]?.starts_at ?? null,
      nextEventId: mine[0]?.id ?? null,
      remaining: mine.length,
    };
  });
}

const editableEvent = z.object({
  id: z.string().uuid(),
  club_id: z.string().uuid(),
  kind: z.enum(eventKinds),
  title: z.string(),
  starts_at: z.string(),
  ends_at: z.string().nullable(),
  place_id: z.string().uuid().nullable(),
  place_name: z.string().nullable(),
  place_url: z.string().nullable(),
  capacity: z.number().nullable(),
  rsvp_deadline: z.string().nullable(),
  round_kind: z.enum(['screen', 'field']).nullable(),
  course_name: z.string().nullable(),
  tee_time: z.string().nullable(),
  series_id: z.string().uuid().nullable(),
  overridden: z.array(z.string()),
  cancelled_at: z.string().nullable(),
});

export type EditableEvent = z.infer<typeof editableEvent> & { facilitator_ids: string[] };

/** SCR-403 수정 모드: RLS(회원 읽기)로 일정과 진행자를 읽는다 */
export async function getEventForEdit(eventId: string): Promise<EditableEvent> {
  const supabase = getSupabase();
  const [ev, fac] = await Promise.all([
    supabase
      .from('events')
      .select(
        'id, club_id, kind, title, starts_at, ends_at, place_id, place_name, place_url, capacity, rsvp_deadline, round_kind, course_name, tee_time, series_id, overridden, cancelled_at',
      )
      .eq('id', eventId)
      .single(),
    supabase.from('event_facilitators').select('user_id').eq('event_id', eventId),
  ]);
  if (ev.error) throw ev.error;
  if (fac.error) throw fac.error;
  return {
    ...editableEvent.parse(ev.data),
    facilitator_ids: z
      .array(z.object({ user_id: z.string().uuid() }))
      .parse(fac.data ?? [])
      .map((f) => f.user_id),
  };
}

export type SeriesScope = 'this' | 'following' | 'all';

/** update_series patch: 바뀐 항목만 (05_API update_series, 0063 _event_apply_patch) */
const seriesPatch = z
  .object({
    title: z.string().trim().min(1).max(80),
    place_id: z.string().uuid().nullable(),
    place_name: z.string().trim().max(60).nullable(),
    place_url: z.string().regex(/^https?:\/\//i).nullable(),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    time: z.string().regex(/^\d{2}:\d{2}$/),
    duration_min: z.number().int().min(1).max(1440).nullable(),
    capacity: z.number().int().positive().nullable(),
    rsvp_deadline_offset_min: z.number().int().min(0).max(43200).nullable(),
    round_kind: z.enum(['screen', 'field']).nullable(),
    course_name: z.string().trim().max(80).nullable(),
    tee_offset_min: z.number().int().min(-720).max(720).nullable(),
    facilitator_ids: z.array(z.string().uuid()),
  })
  .partial()
  .strict();

export type SeriesPatch = z.infer<typeof seriesPatch>;

const updateSeriesResult = z.object({
  updated: z.number().int(),
  recreated: z.number().int(),
  cancelled: z.number().int(),
  skipped_with_records: z.number().int(),
});

export type UpdateSeriesResult = z.infer<typeof updateSeriesResult>;

/** FR-A32 반복 일정 수정 범위. 지난 일정·기록 있는 일정은 서버가 건너뛴다 */
export async function updateSeries(
  eventId: string,
  scope: SeriesScope,
  patch: SeriesPatch,
): Promise<UpdateSeriesResult> {
  const { data, error } = await getSupabase().rpc('update_series', {
    p_event_id: eventId,
    p_scope: scope,
    p_patch: seriesPatch.parse(patch),
    p_overwrite_overridden: false,
  });
  if (error) throw error;
  return updateSeriesResult.parse(data);
}

const cancelResult = z.object({
  cancelled: z.number().int(),
  skipped_with_records: z.number().int(),
});

/** FR-A32 ④ 취소는 삭제가 아니라 표시. 'following'은 시리즈를 끝낸다 */
export async function cancelEvent(
  eventId: string,
  scope: 'this' | 'following',
  reason: string | null,
): Promise<z.infer<typeof cancelResult>> {
  const trimmed = reason?.trim() ?? '';
  const { data, error } = await getSupabase().rpc('cancel_event', {
    p_event_id: eventId,
    p_scope: scope,
    p_reason: z.string().max(200).parse(trimmed) || null,
  });
  if (error) throw error;
  return cancelResult.parse(data);
}

export type ScopeEvent = {
  id: string;
  startsAt: string;
  seriesIndex: number;
  overridden: boolean;
  responders: string[];
};

/** SCR-403a 범위 시트 숫자: 앞으로의(취소 안 된) 회차, 따로 고친 일정, 참석 응답자 */
export async function listScopeEvents(seriesId: string, now: Date): Promise<ScopeEvent[]> {
  const { data, error } = await getSupabase()
    .from('events')
    .select('id, starts_at, series_index, overridden, event_rsvps(user_id, status)')
    .eq('series_id', seriesId)
    .is('cancelled_at', null)
    .gt('starts_at', now.toISOString())
    .order('series_index', { ascending: true });
  if (error) throw error;
  return z
    .array(
      z.object({
        id: z.string().uuid(),
        starts_at: z.string(),
        series_index: z.number().int(),
        overridden: z.array(z.string()),
        event_rsvps: z.array(z.object({ user_id: z.string().uuid(), status: z.string() })),
      }),
    )
    .parse(data ?? [])
    .map((e) => ({
      id: e.id,
      startsAt: e.starts_at,
      seriesIndex: e.series_index,
      overridden: e.overridden.length > 0,
      responders: e.event_rsvps
        .filter((r) => r.status === 'going' || r.status === 'waitlist' || r.status === 'maybe')
        .map((r) => r.user_id),
    }));
}

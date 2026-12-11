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
    .select('series_id, starts_at')
    .in(
      'series_id',
      rows.map((r) => r.id),
    )
    .gte('starts_at', now.toISOString())
    .order('starts_at', { ascending: true });
  if (upcoming.error) throw upcoming.error;
  const events = z
    .array(z.object({ series_id: z.string().uuid(), starts_at: z.string() }))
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
});

export type EditableEvent = z.infer<typeof editableEvent> & { facilitator_ids: string[] };

/** SCR-403 수정 모드: RLS(회원 읽기)로 일정과 진행자를 읽는다 */
export async function getEventForEdit(eventId: string): Promise<EditableEvent> {
  const supabase = getSupabase();
  const [ev, fac] = await Promise.all([
    supabase
      .from('events')
      .select(
        'id, club_id, kind, title, starts_at, ends_at, place_id, place_name, place_url, capacity, rsvp_deadline, round_kind, course_name, tee_time',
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

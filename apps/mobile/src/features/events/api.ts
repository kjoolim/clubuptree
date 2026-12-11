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

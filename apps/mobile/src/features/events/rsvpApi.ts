import { z } from 'zod';

import { getSupabase } from '../../lib/supabase/client';

const rsvpResult = z.object({
  status: z.enum(['going', 'not_going', 'maybe', 'waitlist']),
  waitlist_pos: z.number().nullable().optional(),
});

export type RsvpStatus = z.infer<typeof rsvpResult>['status'];

export async function rsvpEvent(eventId: string, status: Exclude<RsvpStatus, 'waitlist'>, key: string) {
  const { data, error } = await getSupabase().rpc('rsvp', {
    p_event_id: eventId,
    p_status: status,
    p_idempotency_key: key,
  });
  if (error) throw error;
  return rsvpResult.parse(data);
}

/** 참석 응답이 바뀌면 onChange (SCR-102 참석 인원 실시간). 돌려준 함수로 구독을 끊는다 */
export function subscribeEventRsvps(eventId: string, onChange: () => void): () => void {
  const supabase = getSupabase();
  const channel = supabase
    .channel(`event:${eventId}:rsvp`, { config: { private: true } })
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'event_rsvps', filter: `event_id=eq.${eventId}` },
      onChange,
    )
    .subscribe();
  return () => {
    void supabase.removeChannel(channel);
  };
}

export async function listClubEvents(clubId: string, from?: string) {
  const { data, error } = await getSupabase().rpc(
    'list_club_events',
    from ? { p_club_id: clubId, p_from: from } : { p_club_id: clubId },
  );
  if (error) throw error;
  return z
    .array(
      z.object({
        id: z.string().uuid(),
        title: z.string(),
        starts_at: z.string(),
        ends_at: z.string().nullable().optional(),
        place_name: z.string().nullable().optional(),
        capacity: z.number().nullable().optional(),
        going_count: z.number(),
      }),
    )
    .parse(data ?? []);
}

export async function getEventDetail(eventId: string) {
  const { data, error } = await getSupabase().rpc('get_event_detail', { p_event_id: eventId });
  if (error) throw error;
  return z
    .object({
      event: z.object({
        id: z.string().uuid(),
        club_id: z.string().uuid(),
        title: z.string(),
        starts_at: z.string(),
        ends_at: z.string().nullable().optional(),
        place_name: z.string().nullable().optional(),
        place_url: z.string().nullable().optional(),
        capacity: z.number().nullable().optional(),
        rsvp_deadline: z.string().nullable().optional(),
        kind: z.string(),
        handicap_policy_id: z.string().uuid().nullable().optional(),
      }),
      my_rsvp: z
        .object({
          status: z.enum(['going', 'not_going', 'maybe', 'waitlist']),
          waitlist_pos: z.number().nullable().optional(),
        })
        .nullable()
        .optional(),
      going: z.array(z.object({ user_id: z.string().uuid(), name: z.string() })),
      going_count: z.number(),
      waitlist_count: z.number(),
      maybe_count: z.number().optional().default(0),
      not_going_count: z.number().optional().default(0),
      facilitators: z
        .array(z.object({ user_id: z.string().uuid(), name: z.string() }))
        .optional()
        .default([]),
      team_sheet_status: z.enum(['editing', 'final']).nullable().optional().default(null),
    })
    .parse(data);
}

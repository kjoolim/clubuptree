import { z } from 'zod';

import { getSupabase } from '../../lib/supabase/client';

const itemKind = z.enum(['round', 'lunch', 'dinner', 'other']);

const eventItemSchema = z.object({
  id: z.string().uuid(),
  event_id: z.string().uuid(),
  kind: itemKind,
  title: z.string(),
  starts_at: z.string().nullable().optional(),
  place_name: z.string().nullable().optional(),
  rsvp_deadline: z.string().nullable().optional(),
  sort_order: z.number().int(),
  attending_count: z.number().int().optional().default(0),
  guest_count: z.number().int().optional().default(0),
  my_attending: z.boolean().nullable().optional(),
  settlement_status: z.enum(['draft', 'confirmed']).nullable().optional(),
  settlement_total: z.number().nullable().optional(),
  payer_type: z.string().nullable().optional(),
});

export type EventItem = z.infer<typeof eventItemSchema>;
export type EventItemKind = z.infer<typeof itemKind>;

/** CLU-186: 일정 구성 항목 목록 */
export async function listEventItems(eventId: string): Promise<EventItem[]> {
  const { data, error } = await getSupabase().rpc('list_event_items', {
    p_event_id: eventId,
  });
  if (error) throw error;
  return z.array(eventItemSchema).parse(data ?? []);
}

const upsertItemInput = z.object({
  id: z.string().uuid().optional(),
  event_id: z.string().uuid(),
  kind: itemKind,
  title: z.string().trim().min(1).max(40),
  starts_at: z.string().optional().nullable(),
  place_name: z.string().trim().max(80).optional().nullable(),
  rsvp_deadline: z.string().optional().nullable(),
  sort_order: z.number().int().optional(),
});

export type UpsertEventItemInput = z.infer<typeof upsertItemInput>;

export async function upsertEventItem(input: UpsertEventItemInput): Promise<string> {
  const body = upsertItemInput.parse(input);
  const { data, error } = await getSupabase().rpc('upsert_event_item', { p_item: body });
  if (error) throw error;
  return z.string().uuid().parse(data);
}

export async function deleteEventItem(itemId: string): Promise<void> {
  const { error } = await getSupabase().rpc('delete_event_item', { p_item_id: itemId });
  if (error) throw error;
}

export async function setEventItemRsvp(
  itemId: string,
  attending: boolean,
  guestCount = 0,
  guestNames: string[] = [],
): Promise<void> {
  const { error } = await getSupabase().rpc('set_event_item_rsvp', {
    p_item_id: itemId,
    p_attending: attending,
    p_guest_count: guestCount,
    p_guest_names: guestNames,
  });
  if (error) throw error;
}

const itemRsvpRowSchema = z.object({
  user_id: z.string().uuid(),
  name: z.string(),
  is_placeholder: z.boolean(),
  attending: z.boolean(),
  guest_count: z.number().int(),
  guest_names: z.array(z.string()).optional().default([]),
  responded_at: z.string().nullable().optional(),
});

export type EventItemRsvpRow = z.infer<typeof itemRsvpRowSchema>;

/** CLU-186: 항목 참석 명부(일정 going 전원 + 옵트아웃 attending) */
export async function listEventItemRsvps(itemId: string): Promise<EventItemRsvpRow[]> {
  const { data, error } = await getSupabase().rpc('list_event_item_rsvps', {
    p_item_id: itemId,
  });
  if (error) throw error;
  return z.array(itemRsvpRowSchema).parse(data ?? []);
}

/** CLU-186: 운영진이 명부·회원 항목 응답을 대신 입력 */
export async function setMemberItemRsvp(
  itemId: string,
  memberId: string,
  attending: boolean,
  guestCount = 0,
  guestNames: string[] = [],
): Promise<void> {
  const { error } = await getSupabase().rpc('set_member_item_rsvp', {
    p_item_id: itemId,
    p_member_id: memberId,
    p_attending: attending,
    p_guest_count: guestCount,
    p_guest_names: guestNames,
  });
  if (error) throw error;
}

export async function getItemAttendanceSummary(itemId: string) {
  const { data, error } = await getSupabase().rpc('get_item_attendance_summary', {
    p_item_id: itemId,
  });
  if (error) throw error;
  return z
    .object({
      item_id: z.string().uuid(),
      title: z.string(),
      member_count: z.number().int(),
      guest_count: z.number().int(),
      total_heads: z.number().int(),
    })
    .parse(data);
}

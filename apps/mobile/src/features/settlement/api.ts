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

const payerType = z.enum(['club_dues', 'treasurer', 'member', 'self_pay', 'sponsor']);
const subsidyType = z.enum(['none', 'dues_full', 'dues_per_capita', 'sponsor']);
const splitType = z.enum(['equal', 'tiered', 'manual']);
const remainderRound = z.enum(['none', '100', '1000']);
const remainderBearer = z.enum(['treasurer', 'club_dues']);

const settlementRowSchema = z.object({
  item_id: z.string().uuid(),
  payer_type: payerType,
  payer_user_id: z.string().uuid().nullable().optional(),
  subsidy_type: subsidyType,
  subsidy_amount: z.number().nullable().optional(),
  subsidy_sponsor_user_id: z.string().uuid().nullable().optional(),
  subsidy_sponsor_name: z.string().nullable().optional(),
  split_type: splitType,
  tier_member_fee: z.number().nullable().optional(),
  tier_guest_fee: z.number().nullable().optional(),
  tier_exempt_fee: z.number().nullable().optional(),
  total_amount: z.number().int(),
  currency: z.string().optional().default('KRW'),
  remainder_round: remainderRound.optional().default('none'),
  remainder_bearer: remainderBearer.optional().default('treasurer'),
  remainder_amount: z.number().int().optional().default(0),
  status: z.enum(['draft', 'confirmed']),
});

const settlementLineSchema = z.object({
  user_id: z.string().uuid(),
  name: z.string(),
  is_placeholder: z.boolean().optional().default(false),
  included: z.boolean(),
  amount: z.number().int(),
  amount_fixed: z.boolean(),
  tier: z.enum(['member', 'guest', 'exempt']).optional().default('member'),
  guest_count: z.number().int().optional().default(0),
  transfer_status: z.string().nullable().optional(),
  claimed_at: z.string().nullable().optional(),
  amount_at_claim: z.number().nullable().optional(),
  delta: z.number().nullable().optional(),
});

const settlementDetailSchema = z.object({
  item_id: z.string().uuid(),
  settlement: settlementRowSchema.nullable(),
  lines: z.array(settlementLineSchema).default([]),
  my_line: z
    .object({
      amount: z.number().int(),
      transfer_status: z.string(),
      amount_at_claim: z.number().nullable().optional(),
      delta: z.number().nullable().optional(),
      collector_name: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
  is_collector: z.boolean().optional().default(false),
  is_admin: z.boolean().optional().default(false),
});

export type SettlementDetail = z.infer<typeof settlementDetailSchema>;
export type SettlementConfig = z.infer<typeof settlementRowSchema>;
export type SettlementLine = z.infer<typeof settlementLineSchema>;
export type PayerType = z.infer<typeof payerType>;
export type SubsidyType = z.infer<typeof subsidyType>;
export type SplitType = z.infer<typeof splitType>;
export type RemainderRound = z.infer<typeof remainderRound>;
export type RemainderBearer = z.infer<typeof remainderBearer>;

/** CLU-186: 항목 정산 설정·줄 조회 */
export async function getEventItemSettlement(itemId: string): Promise<SettlementDetail> {
  const { data, error } = await getSupabase().rpc('get_event_item_settlement', {
    p_item_id: itemId,
  });
  if (error) throw error;
  return settlementDetailSchema.parse(data);
}

const upsertSettlementInput = z.object({
  payer_type: payerType,
  payer_user_id: z.string().uuid().nullable().optional(),
  subsidy_type: subsidyType,
  subsidy_amount: z.number().int().nullable().optional(),
  subsidy_sponsor_user_id: z.string().uuid().nullable().optional(),
  subsidy_sponsor_name: z.string().nullable().optional(),
  split_type: splitType,
  tier_member_fee: z.number().int().nullable().optional(),
  tier_guest_fee: z.number().int().nullable().optional(),
  tier_exempt_fee: z.number().int().nullable().optional(),
  total_amount: z.number().int().min(0),
  currency: z.string().optional(),
  remainder_round: remainderRound.optional(),
  remainder_bearer: remainderBearer.optional(),
});

export type UpsertSettlementInput = z.infer<typeof upsertSettlementInput>;

export async function upsertEventItemSettlement(
  itemId: string,
  config: UpsertSettlementInput,
): Promise<void> {
  const body = upsertSettlementInput.parse(config);
  const { error } = await getSupabase().rpc('upsert_event_item_settlement', {
    p_item_id: itemId,
    p_config: body,
  });
  if (error) throw error;
}

const saveLineSchema = z.object({
  user_id: z.string().uuid(),
  included: z.boolean(),
  amount: z.number().int().min(0),
  amount_fixed: z.boolean(),
  tier: z.enum(['member', 'guest', 'exempt']).optional(),
  guest_count: z.number().int().min(0).optional(),
});

export type SaveSettlementLine = z.infer<typeof saveLineSchema>;

export async function saveSettlementLines(
  itemId: string,
  lines: SaveSettlementLine[],
  remainderAmount = 0,
): Promise<{ allocated_sum: number; difference: number }> {
  const body = z.array(saveLineSchema).parse(lines);
  const { data, error } = await getSupabase().rpc('save_settlement_lines', {
    p_item_id: itemId,
    p_lines: body,
    p_remainder_amount: remainderAmount,
  });
  if (error) throw error;
  const parsed = z
    .object({
      ok: z.boolean().optional(),
      allocated_sum: z.number().int(),
      difference: z.number().int(),
    })
    .parse(data);
  return { allocated_sum: parsed.allocated_sum, difference: parsed.difference };
}

/** CLU-186: 정산 확정(장부 기록). 수금은 PR4 */
export async function confirmEventItemSettlement(itemId: string): Promise<void> {
  const { error } = await getSupabase().rpc('confirm_event_item_settlement', {
    p_item_id: itemId,
  });
  if (error) throw error;
}

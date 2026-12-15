import { z } from 'zod';

import { getSupabase } from '../../lib/supabase/client';
import {
  pickMySettlementSummary,
  type MySettlementSummary,
  type TransferStatus,
} from './mySettlementSummary';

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

/** CLU-186: 정산 확정(장부 기록) */
export async function confirmEventItemSettlement(itemId: string): Promise<void> {
  const { error } = await getSupabase().rpc('confirm_event_item_settlement', {
    p_item_id: itemId,
  });
  if (error) throw error;
}

/** CLU-186 PR4: 회원 '송금했어요' */
export async function claimSettlementPayment(itemId: string): Promise<void> {
  const { error } = await getSupabase().rpc('claim_settlement_payment', {
    p_item_id: itemId,
  });
  if (error) throw error;
}

/** CLU-186 PR4: 수금자 입금 확인(명부는 바로 확인 가능) */
export async function confirmSettlementPayment(
  itemId: string,
  userId: string,
): Promise<{ placeholder_direct: boolean }> {
  const { data, error } = await getSupabase().rpc('confirm_settlement_payment', {
    p_item_id: itemId,
    p_user_id: userId,
  });
  if (error) throw error;
  const parsed = z
    .object({
      ok: z.boolean().optional(),
      placeholder_direct: z.boolean().optional().default(false),
    })
    .parse(data ?? {});
  return { placeholder_direct: parsed.placeholder_direct };
}

/** CLU-186: 입금 확인 취소 → claimed 또는 none */
export async function unconfirmSettlementPayment(
  itemId: string,
  userId: string,
  reason: string,
): Promise<{ transfer_status: 'claimed' | 'none' }> {
  const { data, error } = await getSupabase().rpc('unconfirm_settlement_payment', {
    p_item_id: itemId,
    p_user_id: userId,
    p_reason: reason,
  });
  if (error) throw error;
  const parsed = z
    .object({
      ok: z.boolean().optional(),
      transfer_status: z.enum(['claimed', 'none']),
    })
    .parse(data ?? {});
  return { transfer_status: parsed.transfer_status };
}

/** CLU-186 PR4: 미입금 리마인드(하루 1회) */
export async function sendSettlementReminders(itemId: string): Promise<number> {
  const { data, error } = await getSupabase().rpc('send_settlement_reminders', {
    p_item_id: itemId,
  });
  if (error) {
    const msg = [error.message, error.details, error.hint].filter(Boolean).join(' ');
    if (msg.includes('RATE_LIMITED')) {
      const limited = new Error('RATE_LIMITED');
      limited.name = 'RATE_LIMITED';
      throw limited;
    }
    throw error;
  }
  return z.number().int().parse(data ?? 0);
}

const prepaidBalancePolicy = z.enum(['to_dues', 'refund', 'extra_charge']);
const prepaidSchema = z.object({
  event_id: z.string().uuid(),
  amount_per_person: z.number().int(),
  currency: z.string().optional().default('KRW'),
  included_kinds: z.array(itemKind).optional().default(['round', 'lunch', 'dinner']),
  balance_policy: prepaidBalancePolicy,
});

export type EventPrepaid = z.infer<typeof prepaidSchema>;
export type PrepaidBalancePolicy = z.infer<typeof prepaidBalancePolicy>;

/** CLU-186 PR4: 일정 참가비 선입금 조회 */
export async function getEventPrepaid(eventId: string): Promise<EventPrepaid | null> {
  const { data, error } = await getSupabase()
    .from('event_prepaid')
    .select('event_id, amount_per_person, currency, included_kinds, balance_policy')
    .eq('event_id', eventId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return prepaidSchema.parse(data);
}

export async function upsertEventPrepaid(
  eventId: string,
  config: {
    amount_per_person: number;
    balance_policy: PrepaidBalancePolicy;
    included_kinds?: EventItemKind[];
    currency?: string;
  },
): Promise<void> {
  const body = z
    .object({
      amount_per_person: z.number().int().min(0),
      balance_policy: prepaidBalancePolicy,
      included_kinds: z.array(itemKind).optional(),
      currency: z.string().optional(),
    })
    .parse(config);
  const { error } = await getSupabase().rpc('upsert_event_prepaid', {
    p_event_id: eventId,
    p_config: body,
  });
  if (error) throw error;
}

const transferStatusSchema = z.enum(['none', 'claimed', 'confirmed']);

/**
 * 마이그레이션 없이 내 정산 한 줄을 보강한다 (CLU-186 PR4).
 * RLS로 본인 줄만 보인다.
 */
export async function getMyEventSettlementSummary(
  eventId: string,
): Promise<MySettlementSummary | null> {
  const sb = getSupabase();
  const { data: items, error: itemsError } = await sb
    .from('event_items')
    .select('id, title')
    .eq('event_id', eventId);
  if (itemsError) throw itemsError;
  const list = z
    .array(z.object({ id: z.string().uuid(), title: z.string() }))
    .parse(items ?? []);
  if (list.length === 0) return null;

  const itemIds = list.map((i) => i.id);
  const [{ data: settlements, error: sErr }, { data: lines, error: lErr }] = await Promise.all([
    sb
      .from('event_item_settlements')
      .select('item_id, status, payer_type')
      .in('item_id', itemIds)
      .eq('status', 'confirmed'),
    sb
      .from('event_item_settlement_lines')
      .select('item_id, amount, transfer_status, amount_at_claim, included')
      .in('item_id', itemIds)
      .eq('included', true)
      .gt('amount', 0),
  ]);
  if (sErr) throw sErr;
  if (lErr) throw lErr;

  const confirmed = new Set(
    z
      .array(
        z.object({
          item_id: z.string().uuid(),
          status: z.string(),
          payer_type: z.string(),
        }),
      )
      .parse(settlements ?? [])
      .filter((s) => s.payer_type !== 'self_pay')
      .map((s) => s.item_id),
  );
  const titleById = new Map(list.map((i) => [i.id, i.title]));
  const rows: MySettlementSummary[] = z
    .array(
      z.object({
        item_id: z.string().uuid(),
        amount: z.number().int(),
        transfer_status: transferStatusSchema,
        amount_at_claim: z.number().nullable().optional(),
        included: z.boolean(),
      }),
    )
    .parse(lines ?? [])
    .filter((l) => confirmed.has(l.item_id))
    .map((l) => ({
      item_id: l.item_id,
      title: titleById.get(l.item_id) ?? '',
      amount: l.amount,
      transfer_status: l.transfer_status as TransferStatus,
      delta:
        l.amount_at_claim != null ? l.amount - l.amount_at_claim : null,
    }));

  return pickMySettlementSummary(rows);
}

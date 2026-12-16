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

const settlementMode = z.enum(['standard', 'flat_cash']);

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
  settlement_mode: settlementMode.optional().default('standard'),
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
  method: z.enum(['transfer', 'cash']).nullable().optional(),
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
export type SettlementMode = z.infer<typeof settlementMode>;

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
  settlement_mode: settlementMode.optional(),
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


const paymentMethodSchema = z.enum(['transfer', 'cash']);
const prepaidPaymentStatusSchema = z.enum(['none', 'claimed', 'confirmed']);
const refundStatusSchema = z.enum(['none', 'pending', 'refunded', 'waived', 'charged']);

const prepaidPaymentLineSchema = z.object({
  id: z.string().uuid(),
  user_id: z.string().uuid(),
  name: z.string(),
  /** 화면에서 list_club_members·명부와 합친다. 옛 응답은 없음 */
  is_placeholder: z.boolean().optional(),
  amount: z.number().int(),
  method: paymentMethodSchema.nullable().optional(),
  status: prepaidPaymentStatusSchema.nullable().optional(),
  claimed_at: z.string().nullable().optional(),
  amount_at_claim: z.number().int().nullable().optional(),
  confirmed_at: z.string().nullable().optional(),
  refund_status: refundStatusSchema.nullable().optional(),
  refund_amount: z.number().int().nullable().optional(),
  refund_method: paymentMethodSchema.nullable().optional(),
  refunded_at: z.string().nullable().optional(),
  balance_amount: z.number().int().nullable().optional(),
  delta: z.number().int().nullable().optional(),
});

const myPrepaidPaymentSchema = z.object({
  id: z.string().uuid(),
  amount: z.number().int(),
  method: paymentMethodSchema,
  status: prepaidPaymentStatusSchema,
  amount_at_claim: z.number().int().nullable().optional(),
  delta: z.number().int().nullable().optional(),
  refund_status: refundStatusSchema,
  refund_amount: z.number().int().nullable().optional(),
  refund_method: paymentMethodSchema.nullable().optional(),
  refunded_at: z.string().nullable().optional(),
  balance_amount: z.number().int().nullable().optional(),
});

const prepaidDetailSchema = z.object({
  event_id: z.string().uuid(),
  prepaid: prepaidSchema.passthrough().nullable(),
  is_treasurer: z.boolean(),
  is_admin: z.boolean(),
  payments: z.array(prepaidPaymentLineSchema).default([]),
  my_payment: myPrepaidPaymentSchema.nullable().optional(),
  sums: z
    .object({
      transfer_confirmed: z.coerce.number().int().optional().default(0),
      cash_confirmed: z.coerce.number().int().optional().default(0),
      pending: z.coerce.number().int().optional().default(0),
    })
    .nullable()
    .optional(),
});

export type PaymentMethod = z.infer<typeof paymentMethodSchema>;
export type PrepaidPaymentLine = z.infer<typeof prepaidPaymentLineSchema>;
export type MyPrepaidPayment = z.infer<typeof myPrepaidPaymentSchema>;
export type EventPrepaidDetail = z.infer<typeof prepaidDetailSchema>;

/** CLU-186 0111: 선입금 수금 상세 */
export async function getEventPrepaidDetail(eventId: string): Promise<EventPrepaidDetail> {
  const { data, error } = await getSupabase().rpc('get_event_prepaid_detail', {
    p_event_id: eventId,
  });
  if (error) throw error;
  return prepaidDetailSchema.parse(data ?? {});
}

export async function syncEventPrepaidPayments(eventId: string): Promise<void> {
  const { error } = await getSupabase().rpc('sync_event_prepaid_payments', {
    p_event_id: eventId,
  });
  if (error) throw error;
}

export async function claimPrepaidPayment(eventId: string): Promise<void> {
  const { error } = await getSupabase().rpc('claim_prepaid_payment', {
    p_event_id: eventId,
  });
  if (error) throw error;
}

export async function confirmPrepaidPayment(eventId: string, userId: string): Promise<void> {
  const { error } = await getSupabase().rpc('confirm_prepaid_payment', {
    p_event_id: eventId,
    p_user_id: userId,
  });
  if (error) throw error;
}

export async function unconfirmPrepaidPayment(
  eventId: string,
  userId: string,
  reason: string,
): Promise<void> {
  const { error } = await getSupabase().rpc('unconfirm_prepaid_payment', {
    p_event_id: eventId,
    p_user_id: userId,
    p_reason: reason,
  });
  if (error) throw error;
}

export async function sendPrepaidReminders(eventId: string): Promise<number> {
  const { data, error } = await getSupabase().rpc('send_prepaid_reminders', {
    p_event_id: eventId,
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

/** p_scope: settlement | prepaid, p_target_id: item_id 또는 event_id (0111 confirm_cash_payments) */
export async function confirmCashPayments(
  kind: 'settlement' | 'prepaid',
  targetId: string,
  userIds: string[],
): Promise<number> {
  const { data, error } = await getSupabase().rpc('confirm_cash_payments', {
    p_scope: kind,
    p_target_id: targetId,
    p_user_ids: userIds,
  });
  if (error) throw error;
  const parsed = z.object({ ok: z.boolean().optional(), count: z.number().int() }).parse(data ?? {});
  return parsed.count;
}

export async function setSettlementPaymentMethod(
  itemId: string,
  userId: string,
  method: PaymentMethod,
): Promise<void> {
  const { error } = await getSupabase().rpc('set_settlement_payment_method', {
    p_item_id: itemId,
    p_user_id: userId,
    p_method: method,
  });
  if (error) throw error;
}

export async function setPrepaidPaymentMethod(
  eventId: string,
  userId: string,
  method: PaymentMethod,
): Promise<void> {
  const { error } = await getSupabase().rpc('set_prepaid_payment_method', {
    p_event_id: eventId,
    p_user_id: userId,
    p_method: method,
  });
  if (error) throw error;
}

export async function computePrepaidBalances(eventId: string): Promise<number> {
  const { data, error } = await getSupabase().rpc('compute_prepaid_balances', {
    p_event_id: eventId,
  });
  if (error) throw error;
  const parsed = z.object({ ok: z.boolean().optional(), count: z.number().int().optional() }).parse(
    data ?? {},
  );
  return parsed.count ?? 0;
}

/** CLU-186 0112: 선입금 환급 완료 / 되돌리기 */
export async function setPrepaidRefundStatus(
  eventId: string,
  userId: string,
  status: 'refunded' | 'pending',
  amount?: number | null,
  method?: PaymentMethod | null,
): Promise<{ refund_status: string }> {
  const { data, error } = await getSupabase().rpc('set_prepaid_refund_status', {
    p_event_id: eventId,
    p_user_id: userId,
    p_status: status,
    p_amount: status === 'refunded' ? amount : null,
    p_method: status === 'refunded' ? method : null,
  });
  if (error) throw error;
  return z
    .object({
      ok: z.boolean().optional(),
      refund_status: z.string(),
      payment_id: z.string().uuid().optional(),
      refund_amount: z.number().int().optional(),
      refund_method: paymentMethodSchema.optional(),
    })
    .parse(data ?? {});
}

/** @deprecated 0112 — setPrepaidRefundStatus 사용 */
export async function markPrepaidRefunded(
  eventId: string,
  userId: string,
  amount: number,
  method: PaymentMethod,
): Promise<void> {
  await setPrepaidRefundStatus(eventId, userId, 'refunded', amount, method);
}

const lateCancelPolicySchema = z.enum(['full_charge', 'percent_charge', 'substitute_first']);

export type ClubLateCancelSettings = {
  cancel_deadline_days: number | null;
  late_cancel_policy: z.infer<typeof lateCancelPolicySchema> | null;
  late_cancel_percent: number | null;
};

export async function getClubLateCancelSettings(clubId: string): Promise<ClubLateCancelSettings> {
  const { data, error } = await getSupabase()
    .from('club_settings')
    .select('cancel_deadline_days, late_cancel_policy, late_cancel_percent')
    .eq('club_id', clubId)
    .maybeSingle();
  if (error) throw error;
  if (!data) {
    return { cancel_deadline_days: null, late_cancel_policy: null, late_cancel_percent: null };
  }
  return z
    .object({
      cancel_deadline_days: z.number().int().nullable(),
      late_cancel_policy: lateCancelPolicySchema.nullable(),
      late_cancel_percent: z.number().int().nullable(),
    })
    .parse(data);
}

const settlementPresetSchema = z.enum([
  'golf_monthly',
  'flat_cash',
  'split_transfer',
  'dues_all',
  'self_pay',
]);

const settlementPresetConfigSchema = z
  .object({
    flatAmount: z.number().int().nonnegative().optional(),
    prepaidAmount: z.number().int().nonnegative().optional(),
    prepaidBalancePolicy: z.enum(['to_dues', 'refund', 'extra_charge']).optional(),
    defaultMethod: paymentMethodSchema.optional(),
  })
  .passthrough();

const clubSettlementSettingsSchema = z.object({
  settlement_preset: settlementPresetSchema.nullable(),
  settlement_preset_config: settlementPresetConfigSchema.default({}),
  cancel_deadline_days: z.number().int().nullable(),
  late_cancel_policy: lateCancelPolicySchema.nullable(),
  late_cancel_percent: z.number().int().nullable(),
});

export type ClubSettlementSettingsRow = z.infer<typeof clubSettlementSettingsSchema>;

/** CLU-186 PR3: 클럽 정산 프리셋·임박 취소 설정 */
export async function getClubSettlementSettings(
  clubId: string,
): Promise<ClubSettlementSettingsRow> {
  const { data, error } = await getSupabase()
    .from('club_settings')
    .select(
      'settlement_preset, settlement_preset_config, cancel_deadline_days, late_cancel_policy, late_cancel_percent',
    )
    .eq('club_id', clubId)
    .maybeSingle();
  if (error) throw error;
  if (!data) {
    return {
      settlement_preset: null,
      settlement_preset_config: {},
      cancel_deadline_days: null,
      late_cancel_policy: null,
      late_cancel_percent: null,
    };
  }
  return clubSettlementSettingsSchema.parse({
    ...data,
    settlement_preset_config: data.settlement_preset_config ?? {},
  });
}

export async function updateClubSettlementSettings(
  clubId: string,
  patch: {
    settlement_preset?: z.infer<typeof settlementPresetSchema> | null;
    settlement_preset_config?: z.infer<typeof settlementPresetConfigSchema>;
    cancel_deadline_days?: number | null;
    late_cancel_policy?: z.infer<typeof lateCancelPolicySchema> | null;
    late_cancel_percent?: number | null;
  },
): Promise<ClubSettlementSettingsRow> {
  const body: Record<string, unknown> = {};
  if ('settlement_preset' in patch) body.settlement_preset = patch.settlement_preset;
  if ('settlement_preset_config' in patch) {
    body.settlement_preset_config = patch.settlement_preset_config ?? {};
  }
  if ('cancel_deadline_days' in patch) body.cancel_deadline_days = patch.cancel_deadline_days;
  if ('late_cancel_policy' in patch) body.late_cancel_policy = patch.late_cancel_policy;
  if ('late_cancel_percent' in patch) body.late_cancel_percent = patch.late_cancel_percent;
  const { data, error } = await getSupabase().rpc('update_club_settings', {
    p_club_id: clubId,
    p_patch: body,
  });
  if (error) throw error;
  return clubSettlementSettingsSchema.parse({
    settlement_preset: data?.settlement_preset ?? null,
    settlement_preset_config: data?.settlement_preset_config ?? {},
    cancel_deadline_days: data?.cancel_deadline_days ?? null,
    late_cancel_policy: data?.late_cancel_policy ?? null,
    late_cancel_percent: data?.late_cancel_percent ?? null,
  });
}

export async function applyEventSettlementPreset(eventId: string): Promise<void> {
  const { error } = await getSupabase().rpc('apply_event_settlement_preset', {
    p_event_id: eventId,
  });
  if (error) throw error;
}

const lateCancelSummarySchema = z.object({
  late_cancel: z.number().int(),
  substituted: z.number().int(),
  pending_substitute: z.number().int(),
  charged: z.number().int(),
  waived: z.number().int(),
  withdrawn: z.number().int().optional().default(0),
});

export type LateCancelSummary = z.infer<typeof lateCancelSummarySchema>;

export async function getLateCancelSummary(eventId: string): Promise<LateCancelSummary> {
  const { data, error } = await getSupabase().rpc('get_late_cancel_summary', {
    p_event_id: eventId,
  });
  if (error) throw error;
  return lateCancelSummarySchema.parse(data ?? {});
}

export async function requestLateCancelSubstitute(
  eventId: string,
  guestName?: string | null,
): Promise<void> {
  const { error } = await getSupabase().rpc('request_late_cancel_substitute', {
    p_event_id: eventId,
    p_guest_name: guestName ?? null,
  });
  if (error) throw error;
}

export async function assignLateCancelSubstitute(
  eventId: string,
  cancelUserId: string,
  substituteUserId: string,
): Promise<void> {
  const { error } = await getSupabase().rpc('assign_late_cancel_substitute', {
    p_event_id: eventId,
    p_cancel_user_id: cancelUserId,
    p_substitute_user_id: substituteUserId,
  });
  if (error) throw error;
}

export async function waiveLateCancel(
  eventId: string,
  userId: string,
  reason: string,
): Promise<void> {
  const { error } = await getSupabase().rpc('waive_late_cancel', {
    p_event_id: eventId,
    p_user_id: userId,
    p_reason: reason,
  });
  if (error) throw error;
}

const lateCancelRowSchema = z.object({
  id: z.string().uuid(),
  event_id: z.string().uuid(),
  user_id: z.string().uuid(),
  policy_applied: lateCancelPolicySchema,
  fee_amount: z.number().int(),
  status: z.string(),
  substitute_user_id: z.string().uuid().nullable().optional(),
  substitute_guest_name: z.string().nullable().optional(),
});

export type LateCancelRow = z.infer<typeof lateCancelRowSchema>;

/** 총무 화면용 임박 취소 목록 (RLS select) */
export async function listEventLateCancels(eventId: string): Promise<LateCancelRow[]> {
  const { data, error } = await getSupabase()
    .from('event_late_cancels')
    .select(
      'id, event_id, user_id, policy_applied, fee_amount, status, substitute_user_id, substitute_guest_name',
    )
    .eq('event_id', eventId)
    .neq('status', 'withdrawn');
  if (error) throw error;
  return z.array(lateCancelRowSchema).parse(data ?? []);
}

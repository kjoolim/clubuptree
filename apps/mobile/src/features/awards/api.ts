import { z } from 'zod';

import { getSupabase } from '../../lib/supabase/client';

const awardTypeRowSchema = z.object({
  id: z.string().uuid(),
  club_id: z.string().uuid(),
  name: z.string(),
  sport: z.string().nullable().optional(),
  method: z.enum(['rank', 'stat', 'manual']),
  criteria: z.record(z.string(), z.unknown()),
  prize: z.string().nullable().optional(),
  prize_amount: z.number().nullable().optional(),
  currency: z.string(),
  priority: z.number(),
  group_key: z.string().nullable().optional(),
  dedupe: z.record(z.string(), z.unknown()),
  active: z.boolean(),
});

export type AwardTypeRow = z.infer<typeof awardTypeRowSchema>;

const skippedSchema = z.object({
  user_id: z.string(),
  reason: z.string(),
  detail: z.string().optional(),
});

const previewRowSchema = z.object({
  award_type_id: z.string().uuid(),
  user_id: z.string().uuid().nullable(),
  basis: z.record(z.string(), z.unknown()),
  skipped: z.array(skippedSchema),
  warnings: z.array(z.string()).optional().default([]),
});

export type AwardPreviewRow = z.infer<typeof previewRowSchema>;

const historyRowSchema = z.object({
  id: z.string().uuid(),
  award_type_id: z.string().uuid(),
  award_name: z.string(),
  event_id: z.string().uuid().nullable().optional(),
  user_id: z.string().uuid(),
  user_name: z.string(),
  granted_at: z.string(),
  basis: z.record(z.string(), z.unknown()),
  override_reason: z.string().nullable().optional(),
  next_eligible_at: z.string().nullable().optional(),
});

export type AwardHistoryRow = z.infer<typeof historyRowSchema>;

export async function listAwardTypes(clubId: string): Promise<AwardTypeRow[]> {
  const { data, error } = await getSupabase()
    .from('award_types')
    .select('*')
    .eq('club_id', clubId)
    .order('priority')
    .order('created_at');
  if (error) throw error;
  return z.array(awardTypeRowSchema).parse(data ?? []);
}

export type AwardTypeUpsert = {
  club_id: string;
  id?: string;
  name: string;
  method: AwardTypeRow['method'];
  criteria?: Record<string, unknown>;
  prize?: string | null;
  prize_amount?: number | null;
  priority?: number;
  group_key?: string | null;
  dedupe?: Record<string, unknown>;
  active?: boolean;
};

export async function upsertAwardType(award: AwardTypeUpsert): Promise<string> {
  const { data, error } = await getSupabase().rpc('upsert_award_type', { p_award_type: award });
  if (error) throw error;
  return z.string().uuid().parse(data);
}

export async function previewAwards(
  eventId: string,
  manual: { award_type_id: string; user_id: string }[] = [],
): Promise<AwardPreviewRow[]> {
  const { data, error } = await getSupabase().rpc('preview_awards', {
    p_event_id: eventId,
    p_manual: manual,
  });
  if (error) throw error;
  return z.array(previewRowSchema).parse(data ?? []);
}

export async function confirmAwards(
  eventId: string,
  grants: { award_type_id: string; user_id: string; basis?: Record<string, unknown> }[],
  overrides: { award_type_id: string; user_id: string; reason: string }[] = [],
): Promise<void> {
  const { error } = await getSupabase().rpc('confirm_awards', {
    p_event_id: eventId,
    p_grants: grants,
    p_overrides: overrides,
  });
  if (error) throw error;
}

export async function getAwardHistory(
  clubId: string,
  opts: {
    user_id?: string;
    award_type_id?: string;
    from?: string;
    to?: string;
  } = {},
): Promise<AwardHistoryRow[]> {
  const { data, error } = await getSupabase().rpc('get_award_history', {
    p_club_id: clubId,
    p_user_id: opts.user_id ?? null,
    p_award_type_id: opts.award_type_id ?? null,
    p_from: opts.from ?? null,
    p_to: opts.to ?? null,
  });
  if (error) throw error;
  return z.array(historyRowSchema).parse(data ?? []);
}

/** 시상 취소 (T-048 / FR-H03). 사유 trim 후 필수 */
export async function revokeAward(grantId: string, reason: string): Promise<void> {
  const trimmed = z.string().trim().min(1).max(200).parse(reason);
  const { error } = await getSupabase().rpc('revoke_award', {
    p_grant_id: grantId,
    p_reason: trimmed,
  });
  if (error) throw error;
}
export type EventAward = {
  award_type_id: string;
  award_name: string;
  user_id: string;
  user_name: string;
  prize: string | null;
};

/** 대회에서 확정된 시상 (SCR-211 회원은 확정 결과만). 시상 항목 우선순위 순 */
export async function listEventAwards(clubId: string, eventId: string): Promise<EventAward[]> {
  const [history, types] = await Promise.all([getAwardHistory(clubId), listAwardTypes(clubId)]);
  const typeById = new Map(types.map((x) => [x.id, x]));
  const order = (id: string) => typeById.get(id)?.priority ?? Number.MAX_SAFE_INTEGER;
  return history
    .filter((g) => g.event_id === eventId)
    .sort((a, b) => order(a.award_type_id) - order(b.award_type_id))
    .map((g) => ({
      award_type_id: g.award_type_id,
      award_name: g.award_name,
      user_id: g.user_id,
      user_name: g.user_name,
      prize: typeById.get(g.award_type_id)?.prize ?? null,
    }));
}

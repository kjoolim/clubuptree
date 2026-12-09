import { z } from 'zod';

import { getSupabase } from '../../lib/supabase/client';

const policyRowSchema = z.object({
  id: z.string().uuid(),
  club_id: z.string().uuid(),
  name: z.string(),
  base: z.enum(['club_screen', 'club_field', 'fixed', 'recent_avg']),
  recent_n: z.number().nullable().optional(),
  rules: z.array(z.record(z.string(), z.unknown())),
  combine: z.enum(['sum', 'best_one']),
  min_value: z.union([z.number(), z.string()]).transform(Number),
  max_value: z.union([z.number(), z.string()]).transform(Number),
  rounding: z.enum(['round', 'floor', 'ceil', 'one_decimal']),
  age_basis: z.enum(['year_end', 'event_date']),
  is_default: z.boolean(),
});

export type HandicapPolicyRow = z.infer<typeof policyRowSchema>;

const previewRowSchema = z.object({
  user_id: z.string().uuid(),
  base: z.union([z.number(), z.string()]).transform(Number),
  final: z.union([z.number(), z.string()]).transform(Number),
  applied: z.array(
    z.object({
      rule_id: z.string(),
      label: z.string(),
      delta: z.union([z.number(), z.string()]).transform(Number),
    }),
  ),
  warnings: z.array(z.string()).optional(),
});

export type HandicapPreviewRow = z.infer<typeof previewRowSchema>;

export async function listHandicapPolicies(clubId: string): Promise<HandicapPolicyRow[]> {
  const { data, error } = await getSupabase()
    .from('handicap_policies')
    .select('*')
    .eq('club_id', clubId)
    .order('is_default', { ascending: false })
    .order('updated_at', { ascending: false });
  if (error) throw error;
  return z.array(policyRowSchema).parse(data ?? []);
}

export type HandicapPolicyUpsert = {
  club_id: string;
  id?: string;
  name: string;
  base: HandicapPolicyRow['base'];
  combine: HandicapPolicyRow['combine'];
  min_value: number;
  max_value: number;
  rounding: HandicapPolicyRow['rounding'];
  age_basis: HandicapPolicyRow['age_basis'];
  rules: unknown[];
  is_default?: boolean;
};

export async function upsertHandicapPolicy(policy: HandicapPolicyUpsert): Promise<string> {
  const { data, error } = await getSupabase().rpc('upsert_handicap_policy', { p_policy: policy });
  if (error) throw error;
  return z.string().uuid().parse(data);
}

export async function getHandicapPreview(eventId: string, policyId?: string): Promise<HandicapPreviewRow[]> {
  const { data, error } = await getSupabase().rpc('get_handicap_preview', {
    p_event_id: eventId,
    p_policy_id: policyId ?? null,
  });
  if (error) throw error;
  return z.array(previewRowSchema).parse(data ?? []);
}

export async function setEventHandicapPolicy(eventId: string, policyId: string): Promise<void> {
  const { error } = await getSupabase().rpc('set_event_handicap_policy', {
    p_event_id: eventId,
    p_policy_id: policyId,
  });
  if (error) throw error;
}

export async function freezeHandicapSnapshot(
  eventId: string,
  overrides: { user_id: string; value: number; reason?: string }[] = [],
  reason?: string,
): Promise<void> {
  const { error } = await getSupabase().rpc('freeze_handicap_snapshot', {
    p_event_id: eventId,
    p_overrides: overrides,
    p_reason: reason ?? null,
  });
  if (error) throw error;
}
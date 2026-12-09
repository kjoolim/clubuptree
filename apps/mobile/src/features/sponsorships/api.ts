import { z } from 'zod';

import { getSupabase } from '../../lib/supabase/client';

const sponsorship = z.object({
  id: z.string().uuid(),
  club_id: z.string().uuid(),
  sponsor_user_id: z.string().uuid().nullable().optional(),
  sponsor_name: z.string().nullable().optional(),
  sponsor_label: z.string().nullable().optional(),
  kind: z.enum(['cash', 'goods']),
  amount: z.number().nullable().optional(),
  currency: z.string(),
  item: z.string().nullable().optional(),
  received_on: z.string(),
  event_id: z.string().uuid().nullable().optional(),
  award_type_id: z.string().uuid().nullable().optional(),
  visibility: z.enum(['admins', 'members']),
  note: z.string().nullable().optional(),
  created_at: z.string(),
});

const summary = z.object({
  year: z.number(),
  total_cash: z.number(),
  goods_count: z.number(),
  by_member: z
    .array(
      z.object({
        user_id: z.string().uuid().nullable().optional(),
        label: z.string(),
        cash_total: z.number(),
        goods_count: z.number(),
      }),
    )
    .nullable()
    .optional(),
});

const finance = z.object({
  year: z.number(),
  dues_collected: z.number(),
  sponsorship_cash: z.number(),
  sponsorship_goods_count: z.number(),
  sponsorship_by_member: z.array(z.unknown()).nullable().optional(),
  admin_view: z.boolean(),
});

export async function addSponsorship(input: Record<string, unknown>) {
  const { data, error } = await getSupabase().rpc('add_sponsorship', { p_item: input });
  if (error) throw error;
  return z.string().uuid().parse(data);
}

export async function updateSponsorship(id: string, patch: Record<string, unknown>) {
  const { data, error } = await getSupabase().rpc('update_sponsorship', { p_id: id, p_patch: patch });
  if (error) throw error;
  return z.object({ ok: z.boolean(), id: z.string().uuid() }).parse(data);
}

export async function deleteSponsorship(id: string) {
  const { data, error } = await getSupabase().rpc('delete_sponsorship', { p_id: id });
  if (error) throw error;
  return z.object({ ok: z.boolean() }).parse(data);
}

export async function listClubSponsorships(clubId: string, year?: number | null) {
  const { data, error } = await getSupabase().rpc('list_club_sponsorships', {
    p_club_id: clubId,
    p_year: year ?? null,
  });
  if (error) throw error;
  return z.array(sponsorship).parse(data ?? []);
}

export async function sponsorshipSummary(clubId: string, year: number) {
  const { data, error } = await getSupabase().rpc('sponsorship_summary', {
    p_club_id: clubId,
    p_year: year,
  });
  if (error) throw error;
  return summary.parse(data);
}

export async function clubFinanceSummary(clubId: string, year: number) {
  const { data, error } = await getSupabase().rpc('club_finance_summary', {
    p_club_id: clubId,
    p_year: year,
  });
  if (error) throw error;
  return finance.parse(data);
}

export function sponsorshipsToCsv(rows: z.infer<typeof sponsorship>[]) {
  const header = ['received_on', 'sponsor', 'kind', 'amount', 'item', 'visibility', 'note'];
  const lines = rows.map((r) =>
    [
      r.received_on,
      r.sponsor_label ?? r.sponsor_name ?? r.sponsor_user_id ?? '',
      r.kind,
      r.amount ?? '',
      r.item ?? '',
      r.visibility,
      (r.note ?? '').replaceAll('\n', ' '),
    ]
      .map((c) => `"${String(c).replaceAll('"', '""')}"`)
      .join(','),
  );
  return [header.join(','), ...lines].join('\n');
}

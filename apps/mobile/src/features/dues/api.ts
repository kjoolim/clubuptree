import { z } from 'zod';

import { getSupabase } from '../../lib/supabase/client';

const paymentRow = z.object({
  user_id: z.string().uuid(),
  name: z.string(),
  paid: z.boolean(),
  paid_at: z.string().nullable().optional(),
  memo: z.string().nullable().optional(),
});

const duesItem = z.object({
  id: z.string().uuid(),
  club_id: z.string().uuid(),
  title: z.string(),
  amount: z.number(),
  currency: z.string(),
  due_on: z.string().nullable().optional(),
  created_at: z.string(),
  paid_by_me: z.boolean(),
  paid_count: z.number().nullable().optional(),
  member_count: z.number().nullable().optional(),
  payments: z.array(paymentRow).nullable().optional(),
});

export async function upsertDuesItem(input: {
  id?: string;
  club_id: string;
  title: string;
  amount: number;
  currency?: string;
  due_on?: string | null;
}) {
  const { data, error } = await getSupabase().rpc('upsert_dues_item', { p_item: input });
  if (error) throw error;
  return z.string().uuid().parse(data);
}

export async function listClubDues(clubId: string) {
  const { data, error } = await getSupabase().rpc('list_club_dues', { p_club_id: clubId });
  if (error) throw error;
  return z.array(duesItem).parse(data ?? []);
}

export async function setDuesPayment(itemId: string, userId: string, paid: boolean, memo?: string) {
  const { data, error } = await getSupabase().rpc('set_dues_payment', {
    p_item_id: itemId,
    p_user_id: userId,
    p_paid: paid,
    p_memo: memo ?? null,
  });
  if (error) throw error;
  return z.object({ ok: z.boolean(), paid: z.boolean() }).parse(data);
}

export async function sendDuesReminders(itemId: string) {
  const { data, error } = await getSupabase().rpc('send_dues_reminders', { p_item_id: itemId });
  if (error) throw error;
  return z.number().parse(data);
}

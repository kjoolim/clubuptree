import { z } from 'zod';

import { getSupabase } from '../../lib/supabase/client';

const iso = z.string().min(1);
const upsertInput = z.object({
  id: z.string().uuid().optional(),
  club_id: z.string().uuid(),
  title: z.string().trim().min(1).max(80),
  starts_at: iso,
  ends_at: iso.optional().nullable(),
  place_name: z.string().trim().max(80).optional().nullable(),
  place_url: z.string().optional().nullable(),
  capacity: z.number().int().positive().optional().nullable(),
  rsvp_deadline: iso.optional().nullable(),
  recurrence: z.string().optional().nullable(),
  kind: z.enum(['regular', 'tournament', 'social']).optional(),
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

import { z } from 'zod';

import { getSupabase } from '../../lib/supabase/client';

const nextEventSchema = z
  .object({
    title: z.string(),
    starts_at: z.string(),
    place_name: z.string().nullable().optional(),
  })
  .nullable();

const switchCardSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  sport: z.enum(['golf', 'jokgu', 'badminton']),
  emblem_path: z.string().nullable().optional(),
  role: z.enum(['owner', 'admin', 'member']),
  level: z.number(),
  display_name: z.string().nullable().optional(),
  next_event: nextEventSchema.optional().default(null),
  unanswered_event_count: z.number().int().nonnegative(),
  pending_join_count: z.number().int().nonnegative(),
});

export type ClubSwitchCard = z.infer<typeof switchCardSchema>;

/** SCR-005a: 클럽 선택/전환 카드를 한 번에 불러온다 */
export async function listClubSwitchCards(): Promise<ClubSwitchCard[]> {
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc('list_club_switch_cards');
  if (error) throw error;
  return z.array(switchCardSchema).parse(data ?? []);
}

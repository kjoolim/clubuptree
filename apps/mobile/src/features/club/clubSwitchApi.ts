import { z } from 'zod';

import { getSupabase } from '../../lib/supabase/client';
import { clubColors } from '../../ui/tokens';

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
  /** RPC에 없어 clubs에서 보강 (마이그레이션 없이 테마 색 엠블럼) */
  theme_color: z.string().optional(),
});

export type ClubSwitchCard = z.infer<typeof switchCardSchema>;

const themeRowSchema = z.object({
  id: z.string().uuid(),
  theme_color: z.string(),
});

/** 종목 기본 엠블럼 색 — theme_color가 없을 때 (refresh ClubSelect) */
export function defaultEmblemColor(sport: ClubSwitchCard['sport']): string {
  if (sport === 'golf') return clubColors[0].hex;
  if (sport === 'jokgu') return clubColors[1].hex;
  return clubColors[3].hex;
}

/** SCR-005a: 클럽 선택/전환 카드를 한 번에 불러온다 */
export async function listClubSwitchCards(): Promise<ClubSwitchCard[]> {
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc('list_club_switch_cards');
  if (error) throw error;
  const rows = z.array(switchCardSchema).parse(data ?? []);
  if (rows.length === 0) return rows;

  const { data: themes, error: themeError } = await supabase
    .from('clubs')
    .select('id, theme_color')
    .in(
      'id',
      rows.map((r) => r.id),
    );
  if (themeError) throw themeError;
  const byId = new Map(
    z
      .array(themeRowSchema)
      .parse(themes ?? [])
      .map((t) => [t.id, t.theme_color] as const),
  );
  return rows.map((r) => ({
    ...r,
    theme_color: byId.get(r.id) ?? defaultEmblemColor(r.sport),
  }));
}

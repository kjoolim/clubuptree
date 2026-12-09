import { z } from 'zod';

import { getSupabase } from '../../lib/supabase/client';

const userSchema = z.object({
  id: z.string().uuid(),
  nickname: z.string().nullable().optional(),
});

const rowSchema = z.object({
  rank: z.number().nullable(),
  user: userSchema,
  value: z.union([z.number(), z.string()]).transform((v) => Number(v)),
  games: z.number(),
  provisional: z.boolean(),
  delta_30d: z.union([z.number(), z.string()]).transform((v) => Number(v)),
});

const statsSchema = z.object({
  rating_series: z.array(z.record(z.string(), z.unknown())),
  recent: z.array(z.record(z.string(), z.unknown())),
  stats: z.object({
    games: z.number(),
    wins: z.number(),
    losses: z.number(),
    win_rate: z.union([z.number(), z.string()]).transform((v) => Number(v)),
    best_partner: z
      .object({
        partner_id: z.string().uuid(),
        nickname: z.string().nullable().optional(),
        wins: z.number(),
        games: z.number(),
        win_rate: z.union([z.number(), z.string()]).transform((v) => Number(v)),
      })
      .nullable()
      .optional(),
  }),
  head_to_head: z.array(z.record(z.string(), z.unknown())),
});

export type LeaderboardRow = z.infer<typeof rowSchema>;
export type MemberStats = z.infer<typeof statsSchema>;

export async function getLeaderboard(
  clubId: string,
  opts?: { metric?: 'elo'; seasonId?: string | null; limit?: number; offset?: number },
): Promise<LeaderboardRow[]> {
  const { data, error } = await getSupabase().rpc('get_leaderboard', {
    p_club_id: clubId,
    p_metric: opts?.metric ?? 'elo',
    p_season_id: opts?.seasonId ?? null,
    p_limit: opts?.limit ?? 50,
    p_offset: opts?.offset ?? 0,
  });
  if (error) throw error;
  return z.array(rowSchema).parse(data ?? []);
}

export async function getMemberStats(
  clubId: string,
  userId: string,
  sport: 'jokgu' | 'golf' = 'jokgu',
): Promise<MemberStats> {
  const { data, error } = await getSupabase().rpc('get_member_stats', {
    p_club_id: clubId,
    p_user_id: userId,
    p_sport: sport,
  });
  if (error) throw error;
  return statsSchema.parse(data);
}

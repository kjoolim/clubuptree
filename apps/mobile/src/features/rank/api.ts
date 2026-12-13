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
  /** 족구만. 0066 이전에 마감된 시즌 순위에는 없다 */
  wins: z.number().nullable().optional(),
});

const recentRoundSchema = z.object({
  match_id: z.string().uuid(),
  played_at: z.string(),
  gross: z.number(),
  round_kind: z.enum(['screen', 'field']),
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
    avg_gross: z.union([z.number(), z.string(), z.null()]).transform((v) => (v == null ? null : Number(v))).optional(),
    best_gross: z.union([z.number(), z.null()]).optional(),
    recent_rounds: z.array(recentRoundSchema).optional(),
  }),
  head_to_head: z.array(z.record(z.string(), z.unknown())),
});

export type GolfRecentRound = z.infer<typeof recentRoundSchema>;

export type LeaderboardRow = z.infer<typeof rowSchema>;
export type MemberStats = z.infer<typeof statsSchema>;

export type LeaderboardMetric = 'elo' | 'handicap_screen' | 'handicap_field' | 'bm_doubles';

export async function getLeaderboard(
  clubId: string,
  opts?: { metric?: LeaderboardMetric; seasonId?: string | null; limit?: number; offset?: number },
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
  metric?: LeaderboardMetric,
): Promise<MemberStats> {
  const { data, error } = await getSupabase().rpc('get_member_stats', {
    p_club_id: clubId,
    p_user_id: userId,
    p_sport: sport,
    p_metric: metric ?? null,
  });
  if (error) throw error;
  return statsSchema.parse(data);
}

const seasonSchema = z.object({
  id: z.string().uuid(),
  club_id: z.string().uuid(),
  name: z.string(),
  starts_on: z.string(),
  ends_on: z.string(),
  closed_at: z.string().nullable().optional(),
  final_standings: z.record(z.string(), z.unknown()).nullable().optional(),
});

export type SeasonRow = z.infer<typeof seasonSchema>;

export async function listSeasons(clubId: string): Promise<SeasonRow[]> {
  const { data, error } = await getSupabase()
    .from('seasons')
    .select('id, club_id, name, starts_on, ends_on, closed_at, final_standings')
    .eq('club_id', clubId)
    .order('starts_on', { ascending: false });
  if (error) throw error;
  return z.array(seasonSchema).parse(data ?? []);
}

export async function createSeason(clubId: string, name?: string): Promise<string> {
  const { data, error } = await getSupabase().rpc('create_season', {
    p_club_id: clubId,
    p_name: name ?? null,
    p_starts_on: null,
  });
  if (error) throw error;
  return z.string().uuid().parse(data);
}

export async function closeSeason(seasonId: string): Promise<void> {
  const { error } = await getSupabase().rpc('close_season', { p_season_id: seasonId });
  if (error) throw error;
}

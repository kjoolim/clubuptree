import { z } from "zod";

import { getSupabase } from "../../lib/supabase/client";

const growthBadgeSchema = z.object({
  id: z.string().uuid(),
  code: z.string(),
  name_key: z.string(),
  icon: z.string(),
  featured: z.boolean(),
  earned_at: z.string(),
});

const growthClubSchema = z.object({
  club_id: z.string().uuid(),
  name: z.string(),
  sport: z.string(),
  level: z.number().int(),
  xp: z.number(),
  celebrated_level: z.number().int(),
  pending: z.boolean(),
  xp_floor: z.number(),
  xp_next: z.number().nullable(),
  badges: z.array(growthBadgeSchema),
  records: z.object({
    attendance: z.number().int(),
    games: z.number().int(),
    wins: z.number().int(),
  }),
});

export type GrowthClub = z.infer<typeof growthClubSchema>;

export function growthQueryKey(userId: string | undefined) {
  return ["me", "growth", userId] as const;
}

/** 다음 레벨까지 비율. 최고 레벨이면 막대를 가득 채우고 남은 XP는 없다. */
export function xpProgress(
  xp: number,
  floor: number,
  next: number | null,
): { ratio: number; remain: number | null } {
  if (next == null || next <= floor) return { ratio: 1, remain: null };
  const remain = Math.max(0, next - xp);
  const ratio = Math.max(0, Math.min(1, (xp - floor) / (next - floor)));
  return { ratio, remain };
}

export async function getMyGrowth(): Promise<GrowthClub[]> {
  const { data, error } = await getSupabase().rpc("get_my_growth");
  if (error) throw error;
  return z.array(growthClubSchema).parse(data ?? []);
}

export async function ackLevelCelebration(clubId: string): Promise<void> {
  const { error } = await getSupabase().rpc("ack_level_celebration", {
    p_club_id: clubId,
  });
  if (error) throw error;
}

import { z } from 'zod';

import { getSupabase } from '../../lib/supabase/client';

const badgeRowSchema = z.object({
  id: z.string().uuid(),
  code: z.string(),
  sport: z.string().nullable(),
  name_key: z.string(),
  desc_key: z.string(),
  icon: z.string(),
  rule: z.record(z.string(), z.unknown()),
});

const userBadgeRowSchema = z.object({
  club_id: z.string().uuid(),
  user_id: z.string().uuid(),
  badge_id: z.string().uuid(),
  earned_at: z.string(),
  featured: z.boolean(),
});

const titleRowSchema = z.object({
  id: z.string().uuid(),
  code: z.string(),
  name_key: z.string(),
  unlock: z.record(z.string(), z.unknown()),
});

export type BadgeRow = z.infer<typeof badgeRowSchema>;
export type UserBadgeRow = z.infer<typeof userBadgeRowSchema>;
export type TitleRow = z.infer<typeof titleRowSchema>;

export type BadgeCatalogItem = BadgeRow & {
  earned: boolean;
  featured: boolean;
  earnedAt: string | null;
};

export async function listBadges(): Promise<BadgeRow[]> {
  const { data, error } = await getSupabase().from('badges').select('*').order('code');
  if (error) throw error;
  return z.array(badgeRowSchema).parse(data ?? []);
}

export async function listUserBadges(clubId: string, userId: string): Promise<UserBadgeRow[]> {
  const { data, error } = await getSupabase()
    .from('user_badges')
    .select('club_id,user_id,badge_id,earned_at,featured')
    .eq('club_id', clubId)
    .eq('user_id', userId);
  if (error) throw error;
  return z.array(userBadgeRowSchema).parse(data ?? []);
}

export async function listTitles(): Promise<TitleRow[]> {
  const { data, error } = await getSupabase().from('titles').select('*').order('code');
  if (error) throw error;
  return z.array(titleRowSchema).parse(data ?? []);
}

export async function loadBadgeCatalog(
  clubId: string,
  userId: string,
): Promise<{ items: BadgeCatalogItem[]; featuredIds: string[] }> {
  const [badges, owned] = await Promise.all([listBadges(), listUserBadges(clubId, userId)]);
  const byId = new Map(owned.map((u) => [u.badge_id, u]));
  const items = badges.map((b) => {
    const row = byId.get(b.id);
    return {
      ...b,
      earned: Boolean(row),
      featured: row?.featured ?? false,
      earnedAt: row?.earned_at ?? null,
    };
  });
  const featuredIds = items.filter((i) => i.featured).map((i) => i.id);
  return { items, featuredIds };
}

export async function setFeaturedBadges(clubId: string, badgeIds: string[]): Promise<void> {
  const { error } = await getSupabase().rpc('set_featured_badges', {
    p_club_id: clubId,
    p_badge_ids: badgeIds,
  });
  if (error) throw error;
}

export async function equipTitle(clubId: string, titleId: string | null): Promise<void> {
  const { error } = await getSupabase().rpc('equip_title', {
    p_club_id: clubId,
    p_title_id: titleId,
  });
  if (error) throw error;
}

export async function getEquippedTitleId(clubId: string, userId: string): Promise<string | null> {
  const { data, error } = await getSupabase()
    .from('club_members')
    .select('equipped_title_id')
    .eq('club_id', clubId)
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  const parsed = z
    .object({ equipped_title_id: z.string().uuid().nullable() })
    .parse(data ?? { equipped_title_id: null });
  return parsed.equipped_title_id;
}

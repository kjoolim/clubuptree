import { z } from 'zod';

import { getSupabase } from '../../lib/supabase/client';
import type { SportCode } from './sport';

export type ClubTemplate = 'event_first' | 'ranking_first' | 'community_first';
export type OperationMode = 'invite' | 'roster';

export type CreateClubSetup = {
  operation_mode?: OperationMode;
  readonly_share?: 'none' | 'cards' | 'link';
  term_name?: string;
  term_starts_on?: string;
  titles?: Array<{
    name: string;
    role: 'owner' | 'admin' | 'member';
    is_owner?: boolean;
    sort_order?: number;
  }>;
};

const clubIdSchema = z.string().uuid();

export async function createClub(input: {
  name: string;
  sport: SportCode;
  region?: string;
  country?: string;
  template: ClubTemplate;
  setup?: CreateClubSetup | null;
}): Promise<string> {
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc('create_club', {
    p_name: input.name.trim(),
    p_sport: input.sport,
    p_region: input.region?.trim() || null,
    p_country: input.country ?? 'KR',
    p_template: input.template,
    p_setup: input.setup ?? null,
  });
  if (error) throw error;
  return clubIdSchema.parse(data);
}

/** FR-B18 골프 출발 기본값 + T-055y 성별 구성 기본값 (club_settings) */
export type GolfGenderMixDefault = 'any' | 'same' | 'mixed';

export type GolfStartDefaults = {
  teeIntervalMin: number;
  splitMinGroups: number;
  courseLabels: readonly [string, string];
  genderMixDefault: GolfGenderMixDefault;
};

export const GOLF_START_DEFAULTS: GolfStartDefaults = {
  teeIntervalMin: 7,
  splitMinGroups: 5,
  courseLabels: ['OUT', 'IN'],
  genderMixDefault: 'any',
};

export const GOLF_TEE_INTERVAL_RANGE = { min: 5, max: 15 } as const;
export const GOLF_SPLIT_RANGE = { min: 2, max: 30 } as const;
export const GOLF_COURSE_LABEL_MAX = 20;

const golfDefaultsRow = z.object({
  golf_tee_interval_min: z.number().int(),
  golf_split_min_groups: z.number().int(),
  golf_course_labels: z.tuple([z.string(), z.string()]),
  golf_gender_mix_default: z.enum(['any', 'same', 'mixed']).optional().default('any'),
});

function toGolfDefaults(row: z.infer<typeof golfDefaultsRow>): GolfStartDefaults {
  return {
    teeIntervalMin: row.golf_tee_interval_min,
    splitMinGroups: row.golf_split_min_groups,
    courseLabels: row.golf_course_labels,
    genderMixDefault: row.golf_gender_mix_default,
  };
}

export async function getGolfStartDefaults(clubId: string): Promise<GolfStartDefaults> {
  const { data, error } = await getSupabase()
    .from('club_settings')
    .select(
      'golf_tee_interval_min,golf_split_min_groups,golf_course_labels,golf_gender_mix_default',
    )
    .eq('club_id', clubId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return GOLF_START_DEFAULTS;
  return toGolfDefaults(golfDefaultsRow.parse(data));
}

export async function updateGolfStartDefaults(
  clubId: string,
  patch: Partial<GolfStartDefaults>,
): Promise<GolfStartDefaults> {
  const body: Record<string, unknown> = {};
  if (patch.teeIntervalMin != null) body.golf_tee_interval_min = patch.teeIntervalMin;
  if (patch.splitMinGroups != null) body.golf_split_min_groups = patch.splitMinGroups;
  if (patch.courseLabels) body.golf_course_labels = patch.courseLabels.map((s) => s.trim());
  if (patch.genderMixDefault != null) body.golf_gender_mix_default = patch.genderMixDefault;
  const { data, error } = await getSupabase().rpc('update_club_settings', {
    p_club_id: clubId,
    p_patch: body,
  });
  if (error) throw error;
  return toGolfDefaults(golfDefaultsRow.parse(data));
}

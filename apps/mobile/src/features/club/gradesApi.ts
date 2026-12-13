import { z } from "zod";

import { getSupabase } from "../../lib/supabase/client";

const gradeRowSchema = z.object({
  user_id: z.string().uuid(),
  grade: z.string(),
  region_note: z.string().nullable(),
  updated_at: z.string(),
});

export type MemberGradeRow = z.infer<typeof gradeRowSchema>;

const bmSettingsSchema = z.object({
  bm_formats: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      points: z.number().int(),
      games_to_win: z.number().int(),
      deuce_cap: z.number().int().nullable().optional(),
    }),
  ),
  bm_grades: z.array(z.string()),
  bm_rules: z.object({
    queue_modes: z.array(z.enum(["solo", "pair", "four"])),
    max_grade_gap: z.number().int(),
    max_consecutive: z.number().int(),
    call_timeout_min: z.number().int(),
    game_overtime_min: z.number().int(),
    auto_close_hours: z.number().int(),
    require_score: z.boolean(),
  }),
});

export type BmSettings = z.infer<typeof bmSettingsSchema>;
export type BmFormat = BmSettings["bm_formats"][number];
export type BmRules = BmSettings["bm_rules"];

/** SCR-614 · FR-I01·I02 — club_settings bm_* (회원 읽기 RLS) */
export async function getBmSettings(clubId: string): Promise<BmSettings> {
  const { data, error } = await getSupabase()
    .from("club_settings")
    .select("bm_formats,bm_grades,bm_rules")
    .eq("club_id", clubId)
    .single();
  if (error) throw error;
  return bmSettingsSchema.parse(data);
}

export async function updateBmSettings(
  clubId: string,
  patch: Partial<Pick<BmSettings, "bm_formats" | "bm_grades" | "bm_rules">>,
): Promise<BmSettings> {
  const { data, error } = await getSupabase().rpc("update_club_settings", {
    p_club_id: clubId,
    p_patch: patch,
  });
  if (error) throw error;
  return bmSettingsSchema.parse(data);
}

export async function listMemberGrades(clubId: string): Promise<MemberGradeRow[]> {
  const { data, error } = await getSupabase()
    .from("member_grades")
    .select("user_id,grade,region_note,updated_at")
    .eq("club_id", clubId);
  if (error) throw error;
  return z.array(gradeRowSchema).parse(data ?? []);
}

export async function setMemberGrade(input: {
  clubId: string;
  userId: string;
  grade: string | null;
  regionNote?: string | null;
}): Promise<void> {
  const { error } = await getSupabase().rpc("set_member_grade", {
    p_club_id: input.clubId,
    p_user_id: input.userId,
    p_grade: input.grade,
    p_region_note: input.regionNote ?? null,
  });
  if (error) throw error;
}

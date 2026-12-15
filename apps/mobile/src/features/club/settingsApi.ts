import { z } from "zod";

import { getSupabase } from "../../lib/supabase/client";

const settingsSchema = z.object({
  join_mode: z.enum(["auto", "approval"]),
  invite_policy: z.enum(["admins_only", "all_members"]),
  require_real_name: z.boolean(),
  require_bylaw_consent: z.boolean(),
  visibility: z.enum(["private", "public"]),
  operation_mode: z.enum(["invite", "roster"]),
  readonly_share: z.enum(["none", "cards", "link"]),
  auto_confirm_hours: z.number().int(),
  team_making_policy: z.enum(["admins_only", "admins_and_facilitators", "all_members"]),
  group_reveal_default: z.enum(["on_finalize", "scheduled", "manual"]),
  group_makers: z.array(z.string().uuid()),
  jokgu_players: z.number().int(),
  jokgu_sets_to_win: z.number().int(),
  jokgu_points_per_set: z.number().int(),
  jokgu_deuce_cap: z.number().int().nullable(),
  member_scorecard_ocr_enabled: z.boolean().optional().default(true),
});

export type ClubSettingsRow = z.infer<typeof settingsSchema>;
export type ClubSettingsPatch = Partial<
  Pick<
    ClubSettingsRow,
    | "join_mode"
    | "invite_policy"
    | "require_real_name"
    | "require_bylaw_consent"
    | "operation_mode"
    | "readonly_share"
    | "team_making_policy"
    | "group_reveal_default"
    | "group_makers"
    | "member_scorecard_ocr_enabled"
  >
> & { match_chair_ids?: string[] };

const SETTINGS_COLUMNS = Object.keys(settingsSchema.shape).join(",");

const clubSchema = z.object({
  name: z.string(),
  sport: z.enum(["golf", "jokgu", "badminton"]),
  region: z.string().nullable(),
});

const termSchema = z.object({ name: z.string() });

export type ClubSettingsOverview = {
  settings: ClubSettingsRow;
  club: z.infer<typeof clubSchema>;
  /** 지금 임기 이름 (없으면 null) */
  termName: string | null;
  titleCount: number;
};

/** SCR-424 줄 오른쪽 요약에 쓰는 값 (club_settings·clubs·club_terms·club_titles는 회원 읽기 RLS) */
export async function getClubSettingsOverview(clubId: string): Promise<ClubSettingsOverview> {
  const supabase = getSupabase();
  const [settings, club, term, titles] = await Promise.all([
    supabase.from("club_settings").select(SETTINGS_COLUMNS).eq("club_id", clubId).single(),
    supabase.from("clubs").select("name,sport,region").eq("id", clubId).single(),
    supabase
      .from("club_terms")
      .select("name")
      .eq("club_id", clubId)
      .eq("status", "active")
      .maybeSingle(),
    supabase
      .from("club_titles")
      .select("id", { count: "exact", head: true })
      .eq("club_id", clubId)
      .is("archived_at", null),
  ]);
  for (const res of [settings, club, term, titles]) if (res.error) throw res.error;
  return {
    settings: settingsSchema.parse(settings.data),
    club: clubSchema.parse(club.data),
    termName: term.data ? termSchema.parse(term.data).name : null,
    titleCount: z
      .number()
      .int()
      .parse(titles.count ?? 0),
  };
}

export async function updateClubSettings(
  clubId: string,
  patch: ClubSettingsPatch,
): Promise<ClubSettingsRow> {
  const { data, error } = await getSupabase().rpc("update_club_settings", {
    p_club_id: clubId,
    p_patch: patch,
  });
  if (error) throw error;
  return settingsSchema.parse(data);
}

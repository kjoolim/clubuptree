import { z } from "zod";

import { getSupabase } from "../../lib/supabase/client";

const clubInfoSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  sport: z.enum(["golf", "jokgu"]),
  region: z.string().nullable(),
  intro: z.string().nullable(),
  theme_color: z.string(),
});

export type ClubInfo = z.infer<typeof clubInfoSchema>;
export type ClubInfoPatch = Partial<
  Pick<ClubInfo, "name" | "sport" | "region" | "intro" | "theme_color">
>;

export const CLUB_NAME_RANGE = { min: 2, max: 30 } as const;
export const CLUB_INTRO_MAX = 200;
export const CLUB_REGION_MAX = 30;

/** SCR-424a 클럽 기본 정보 + 종목을 바꿀 수 있는지 (경기 기록이 하나라도 있으면 못 바꿈) */
export async function getClubInfo(
  clubId: string,
): Promise<{ info: ClubInfo; hasMatches: boolean }> {
  const supabase = getSupabase();
  const [club, matches] = await Promise.all([
    supabase
      .from("clubs")
      .select("id,name,sport,region,intro,theme_color")
      .eq("id", clubId)
      .single(),
    supabase.from("matches").select("id", { count: "exact", head: true }).eq("club_id", clubId),
  ]);
  if (club.error) throw club.error;
  if (matches.error) throw matches.error;
  return {
    info: clubInfoSchema.parse(club.data),
    hasMatches:
      z
        .number()
        .int()
        .parse(matches.count ?? 0) > 0,
  };
}

export type UpdateClubError = "forbidden" | "sportLocked" | "invalid" | "failed";

export class UpdateClubFailed extends Error {
  constructor(readonly kind: UpdateClubError) {
    super(kind);
  }
}

/** update_club RPC (운영진만, 0067). 서버 오류 코드를 화면 문구 종류로 바꾼다 */
export async function updateClub(clubId: string, patch: ClubInfoPatch): Promise<ClubInfo> {
  const { data, error } = await getSupabase().rpc("update_club", {
    p_club_id: clubId,
    p_patch: patch,
  });
  if (error) {
    const msg = error.message ?? "";
    throw new UpdateClubFailed(
      msg.includes("SPORT_LOCKED")
        ? "sportLocked"
        : msg.includes("FORBIDDEN")
          ? "forbidden"
          : msg.includes("VALIDATION_FAILED")
            ? "invalid"
            : "failed",
    );
  }
  return clubInfoSchema.parse(data);
}

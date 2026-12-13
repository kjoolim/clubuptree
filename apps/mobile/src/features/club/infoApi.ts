import { z } from "zod";

import { getSupabase } from "../../lib/supabase/client";

const clubInfoSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  sport: z.enum(["golf", "jokgu", "badminton"]),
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

/** SCR-424a 클럽 기본 정보 + 종목 잠금(경기 기록·종목 전용 데이터) */
export async function getClubInfo(
  clubId: string,
): Promise<{ info: ClubInfo; sportLocked: boolean }> {
  const supabase = getSupabase();
  const [club, locked] = await Promise.all([
    supabase
      .from("clubs")
      .select("id,name,sport,region,intro,theme_color")
      .eq("id", clubId)
      .single(),
    supabase.rpc("is_club_sport_locked", { p_club_id: clubId }),
  ]);
  if (club.error) throw club.error;
  if (locked.error) throw locked.error;
  return {
    info: clubInfoSchema.parse(club.data),
    sportLocked: z.boolean().parse(locked.data),
  };
}

export type UpdateClubError = "forbidden" | "sportLocked" | "invalid" | "failed";

export class UpdateClubFailed extends Error {
  constructor(readonly kind: UpdateClubError) {
    super(kind);
  }
}

/** update_club RPC (운영진만, 0067·0071). 서버 오류 코드를 화면 문구 종류로 바꾼다 */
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

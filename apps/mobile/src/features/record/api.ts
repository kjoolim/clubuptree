import { z } from "zod";

import { getSupabase } from "../../lib/supabase/client";

// SCR-201 기록 탭 (FR-B03, T-035a): 확인 카드·최근 경기 줄에 필요한 것을 한 번에 가져온다

const feedMatchSchema = z.object({
  id: z.string().uuid(),
  sport: z.string(),
  status: z.string(),
  played_at: z.string(),
  entered_by: z.string().uuid(),
  auto_confirm_at: z.string().nullable(),
  match_participants: z.array(
    z.object({
      user_id: z.string().uuid(),
      side: z.number(),
      result: z.coerce.number().nullable(),
    }),
  ),
  jokgu_sets: z.array(z.object({ set_no: z.number(), side1: z.number(), side2: z.number() })),
  golf_rounds: z
    .object({
      round_kind: z.enum(["screen", "field"]),
      course_name: z.string(),
      holes: z.number(),
      par: z.number(),
    })
    .nullable(),
  golf_scores: z.array(z.object({ user_id: z.string().uuid(), gross: z.number() })),
});

export type FeedMatch = z.infer<typeof feedMatchSchema>;

/** 내가 뛴 경기만 (me 별칭 !inner로 거르고, match_participants는 전원을 그대로 받는다) */
export async function listRecordFeed(
  clubId: string,
  userId: string,
  limit = 20,
): Promise<FeedMatch[]> {
  const { data, error } = await getSupabase()
    .from("matches")
    .select(
      "id,sport,status,played_at,entered_by,auto_confirm_at," +
        "me:match_participants!inner(user_id)," +
        "match_participants(user_id,side,result),jokgu_sets(set_no,side1,side2)," +
        "golf_rounds(round_kind,course_name,holes,par),golf_scores(user_id,gross)",
    )
    .eq("club_id", clubId)
    .eq("me.user_id", userId)
    .in("status", ["pending", "confirmed", "disputed"])
    .order("played_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return z.array(feedMatchSchema).parse(data ?? []);
}

/** 내 실력 점수 변동 (확정 경기 줄 "실력 점수 −9.4") */
export async function listMyEloDeltas(
  clubId: string,
  userId: string,
  matchIds: string[],
): Promise<Record<string, number>> {
  if (!matchIds.length) return {};
  const { data, error } = await getSupabase()
    .from("rating_events")
    .select("match_id,delta")
    .eq("club_id", clubId)
    .eq("user_id", userId)
    .eq("metric", "elo")
    .in("match_id", matchIds);
  if (error) throw error;
  const rows = z
    .array(z.object({ match_id: z.string().uuid(), delta: z.coerce.number() }))
    .parse(data ?? []);
  return Object.fromEntries(rows.map((r) => [r.match_id, r.delta]));
}

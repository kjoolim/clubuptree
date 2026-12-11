import { z } from "zod";

import { getSupabase } from "../../lib/supabase/client";
import { listClubMembers } from "./membersApi";

export type ClubMenuSummary = {
  memberCount: number;
  /** 이 클럽에서 쓰는 내 이름 (표시 이름 우선, 없으면 닉네임) */
  myName: string | null;
  /** 가입 승인을 기다리는 사람 (운영진만 셀 수 있음, 아니면 0) */
  pendingCount: number;
  /** 초대 권한 (can_invite: 운영진 또는 초대 권한이 회원 모두) */
  canInvite: boolean;
  /** 클럽 색 (엠블럼 배경, T-007c) */
  themeColor: string | null;
};

const countSchema = z.number().int().nonnegative();

/** 가입 대기 수: club_members RLS(P9)로 운영진만 pending 줄을 읽는다 */
export async function countPendingMembers(clubId: string): Promise<number> {
  const { count, error } = await getSupabase()
    .from("club_members")
    .select("user_id", { count: "exact", head: true })
    .eq("club_id", clubId)
    .eq("status", "pending");
  if (error) throw error;
  return countSchema.parse(count ?? 0);
}

/** SCR-401 클럽 카드·운영 배지·나 묶음 */
export async function getClubMenuSummary(
  clubId: string,
  userId: string | null,
  isAdmin: boolean,
): Promise<ClubMenuSummary> {
  const [members, pendingCount, canInvite, themeColor] = await Promise.all([
    listClubMembers(clubId),
    isAdmin ? countPendingMembers(clubId) : Promise.resolve(0),
    getSupabase()
      .rpc("can_invite", { p_club: clubId })
      .then(({ data, error }) => {
        if (error) throw error;
        return z.boolean().parse(data);
      }),
    getSupabase()
      .from("clubs")
      .select("theme_color")
      .eq("id", clubId)
      .single()
      .then(({ data, error }) => {
        if (error) throw error;
        return z.object({ theme_color: z.string() }).parse(data).theme_color;
      }),
  ]);
  return {
    memberCount: members.length,
    myName: members.find((m) => m.user_id === userId)?.name ?? null,
    pendingCount,
    canInvite,
    themeColor,
  };
}

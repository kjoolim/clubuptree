import { z } from "zod";

import { getSupabase } from "../../lib/supabase/client";

const clubSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  sport: z.enum(["golf", "jokgu", "badminton"]),
  emblem_path: z.string().nullable().optional(),
  role: z.enum(["owner", "admin", "member"]),
  level: z.number(),
  display_name: z.string().nullable().optional(),
});

const memberSchema = z.object({
  user_id: z.string().uuid(),
  role: z.enum(["owner", "admin", "member"]),
  level: z.number(),
  is_facilitator: z.boolean(),
  name: z.string(),
  avatar_path: z.string().nullable().optional(),
  match_chair: z.boolean().optional().default(false),
  /** profiles.is_placeholder. 배포 중 옛 응답은 false */
  is_placeholder: z.boolean().optional().default(false),
});

const pendingSchema = z.object({
  user_id: z.string().uuid(),
  name: z.string(),
  display_name: z.string().nullable().optional(),
  join_message: z.string().nullable().optional(),
  requested_at: z.string(),
});

export type ClubMember = z.infer<typeof memberSchema>;
export type PendingMember = z.infer<typeof pendingSchema>;

export async function listMyClubs() {
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc("list_my_clubs");
  if (error) throw error;
  return z.array(clubSchema).parse(data ?? []);
}

/** 일정 상세 등 — 스토어에 없을 때 클럽 종목만 조회 (T-133) */
export async function getClubSport(clubId: string): Promise<"golf" | "jokgu" | "badminton" | null> {
  const { data, error } = await getSupabase()
    .from("clubs")
    .select("sport")
    .eq("id", clubId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return z.enum(["golf", "jokgu", "badminton"]).parse(data.sport);
}

export async function listClubMembers(clubId: string) {
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc("list_club_members", { p_club_id: clubId });
  if (error) throw error;
  return z.array(memberSchema).parse(data ?? []);
}

/** T-014a: 가입 대기 목록 (운영진) */
export async function listPendingMembers(clubId: string) {
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc("list_pending_members", { p_club_id: clubId });
  if (error) throw error;
  return z.array(pendingSchema).parse(data ?? []);
}

export async function setMemberRole(clubId: string, userId: string, role: "admin" | "member") {
  const supabase = getSupabase();
  const { error } = await supabase.rpc("set_member_role", {
    p_club_id: clubId,
    p_user_id: userId,
    p_role: role,
  });
  if (error) throw error;
}

export async function approveMember(clubId: string, userId: string) {
  const supabase = getSupabase();
  const { error } = await supabase.rpc("approve_member", {
    p_club_id: clubId,
    p_user_id: userId,
  });
  if (error) throw error;
}

export async function rejectMember(clubId: string, userId: string) {
  const supabase = getSupabase();
  const { error } = await supabase.rpc("reject_member", {
    p_club_id: clubId,
    p_user_id: userId,
  });
  if (error) throw error;
}

import { z } from "zod";

import { getSupabase } from "../../lib/supabase/client";

// 운영진 임기·직책 (FR-A23·A25, SCR-433·433a, 05_API 2.9)
// club_terms·club_titles·term_officers는 회원 읽기(RLS P12), 쓰기는 RPC만.

const roleSchema = z.enum(["owner", "admin", "member"]);

const titleSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  role: roleSchema,
  is_owner: z.boolean(),
  sort_order: z.number(),
  archived_at: z.string().nullable(),
});
export type ClubTitle = z.infer<typeof titleSchema>;

const termSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  starts_on: z.string(),
  ends_on: z.string().nullable(),
  status: z.enum(["planned", "active", "closed"]),
});
export type ClubTerm = z.infer<typeof termSchema>;

const officerSchema = z.object({
  user_id: z.string().uuid(),
  name: z.string(),
  title: z.string(),
  title_id: z.string().uuid().nullable(),
  role: roleSchema,
});
export type TermOfficer = z.infer<typeof officerSchema>;

const summarySchema = z.object({
  term: termSchema,
  officers: z.array(officerSchema),
  matches: z.number(),
  events: z.number(),
  tournaments: z.number(),
  awards: z.array(
    z.object({
      award: z.string(),
      user_id: z.string().uuid(),
      name: z.string(),
      granted_at: z.string(),
    }),
  ),
  sponsorship_total: z.number(),
  /** 운영진에게만 온다 */
  dues_total: z.number().optional(),
});
export type TermSummary = z.infer<typeof summarySchema>;

/** 보관한 직책도 함께, 순서대로 */
export async function listTitles(clubId: string): Promise<ClubTitle[]> {
  const { data, error } = await getSupabase()
    .from("club_titles")
    .select("id,name,role,is_owner,sort_order,archived_at")
    .eq("club_id", clubId)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });
  if (error) throw error;
  return z.array(titleSchema).parse(data ?? []);
}

/** 최근 임기부터 */
export async function listTerms(clubId: string): Promise<ClubTerm[]> {
  const { data, error } = await getSupabase()
    .from("club_terms")
    .select("id,name,starts_on,ends_on,status")
    .eq("club_id", clubId)
    .order("starts_on", { ascending: false });
  if (error) throw error;
  return z.array(termSchema).parse(data ?? []);
}

export async function getTermSummary(clubId: string, termId: string): Promise<TermSummary> {
  const { data, error } = await getSupabase().rpc("get_term_summary", {
    p_club_id: clubId,
    p_term_id: termId,
  });
  if (error) throw error;
  return summarySchema.parse(data);
}

const titleInput = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(20),
  role: z.enum(["admin", "member"]),
});
export type TitleInput = z.infer<typeof titleInput>;

export async function upsertTitle(clubId: string, input: TitleInput): Promise<string> {
  const { data, error } = await getSupabase().rpc("upsert_club_title", {
    p_club_id: clubId,
    p_title: titleInput.parse(input),
  });
  if (error) throw error;
  return z.string().uuid().parse(data);
}

export async function reorderTitles(clubId: string, titleIds: string[]): Promise<void> {
  const { error } = await getSupabase().rpc("reorder_club_titles", {
    p_club_id: clubId,
    p_title_ids: titleIds,
  });
  if (error) throw error;
}

export async function archiveTitle(titleId: string): Promise<void> {
  const { error } = await getSupabase().rpc("archive_club_title", { p_title_id: titleId });
  if (error) throw error;
}

const termInput = z.object({
  name: z.string().trim().min(1).max(30),
  starts_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  ends_on: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
});
export type TermInput = z.infer<typeof termInput>;

export async function createTerm(clubId: string, input: TermInput): Promise<string> {
  const v = termInput.parse(input);
  const { data, error } = await getSupabase().rpc("create_term", {
    p_club_id: clubId,
    p_name: v.name,
    p_starts_on: v.starts_on,
    p_ends_on: v.ends_on,
  });
  if (error) throw error;
  return z.string().uuid().parse(data);
}

export async function updateTerm(termId: string, input: TermInput): Promise<void> {
  const v = termInput.parse(input);
  const { error } = await getSupabase().rpc("update_term", {
    p_term_id: termId,
    p_patch: { ...v, ends_on: v.ends_on ?? "" },
  });
  if (error) throw error;
}

export async function setTermOfficers(
  termId: string,
  officers: { user_id: string; title_id: string }[],
): Promise<void> {
  const { error } = await getSupabase().rpc("set_term_officers", {
    p_term_id: termId,
    p_officers: officers,
  });
  if (error) throw error;
}

/** RPC 오류 코드(05_API 1.3). 알 수 없으면 null */
export function rpcErrorCode(error: unknown): string | null {
  const message = (error as { message?: unknown } | null)?.message;
  return typeof message === "string" && /^[A-Z_]+$/.test(message) ? message : null;
}

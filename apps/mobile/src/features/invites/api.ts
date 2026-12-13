import { z } from "zod";

import { getSupabase } from "../../lib/supabase/client";

const createResultSchema = z.object({
  code: z.string().length(6),
  url: z.string(),
  id: z.string().uuid(),
});

const inviteRowSchema = z.object({
  id: z.string().uuid(),
  code: z.string(),
  created_by: z.string().uuid(),
  uses: z.number(),
  max_uses: z.number().nullable(),
  expires_at: z.string().nullable(),
  revoked: z.boolean(),
  created_at: z.string(),
});

const previewSchema = z.object({
  code: z.string(),
  club: z.object({
    id: z.string().uuid(),
    name: z.string(),
    sport: z.enum(["golf", "jokgu", "badminton"]),
    region: z.string().nullable().optional(),
    emblem_path: z.string().nullable().optional(),
    intro: z.string().nullable().optional(),
  }),
  member_count: z.number(),
  requires_bylaw_consent: z.boolean(),
  require_real_name: z.boolean(),
  bylaw_summary: z
    .object({
      version_id: z.string().uuid(),
      version_no: z.coerce.number(),
      articles: z.array(
        z.object({
          number: z.string(),
          title: z.string(),
          body: z.string(),
        }),
      ),
    })
    .nullable()
    .optional(),
  join_mode: z.string(),
  expires_at: z.string().nullable().optional(),
  next_event: z
    .object({
      title: z.string(),
      starts_at: z.string(),
      place_name: z.string().nullable().optional(),
      kind: z.string().optional(),
      round_kind: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
});

export type InvitePreview = z.infer<typeof previewSchema>;
export type InviteRow = z.infer<typeof inviteRowSchema>;

export async function createInvite(input: {
  clubId: string;
  expiresAt?: string | null;
  maxUses?: number | null;
}) {
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc("create_invite", {
    p_club_id: input.clubId,
    p_expires_at: input.expiresAt ?? null,
    p_max_uses: input.maxUses ?? null,
  });
  if (error) throw error;
  return createResultSchema.parse(data);
}

export async function listInvites(clubId: string): Promise<InviteRow[]> {
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc("list_invites", { p_club_id: clubId });
  if (error) throw error;
  return z.array(inviteRowSchema).parse(data ?? []);
}

export async function revokeInvite(inviteId: string): Promise<void> {
  const supabase = getSupabase();
  const { error } = await supabase.rpc("revoke_invite", { p_invite_id: inviteId });
  if (error) throw error;
}

export async function previewInvite(code: string): Promise<InvitePreview> {
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc("preview_invite", { p_code: code });
  if (error) throw error;
  return previewSchema.parse(data);
}

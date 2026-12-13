import { z } from "zod";

import { getSupabase } from "../../lib/supabase/client";

const articleSchema = z.object({
  id: z.string().uuid().optional(),
  chapter: z.string().nullable().optional(),
  ord: z.number(),
  number: z.string(),
  title: z.string(),
  body: z.string(),
});

const versionSchema = z.object({
  id: z.string().uuid(),
  club_id: z.string().uuid().optional(),
  version_no: z.number(),
  status: z.enum(["draft", "proposed", "active", "superseded", "rejected"]),
  reason: z.string().nullable().optional(),
  effective_at: z.string().nullable().optional(),
  created_at: z.string().optional(),
});

const bylawPayload = z.object({
  version: versionSchema.nullable(),
  articles: z.array(articleSchema),
});

const versionListItem = z.object({
  id: z.string().uuid(),
  version_no: z.number(),
  status: z.enum(["draft", "proposed", "active", "superseded", "rejected"]),
  reason: z.string().nullable().optional(),
  effective_at: z.string().nullable().optional(),
  created_at: z.string().optional(),
});

const searchHit = z.object({
  id: z.string().uuid(),
  number: z.string(),
  title: z.string(),
  chapter: z.string().nullable().optional(),
  snippet: z.string(),
});

export type BylawArticle = z.infer<typeof articleSchema>;
export type BylawVersion = z.infer<typeof versionSchema>;
export type BylawVersionListItem = z.infer<typeof versionListItem>;

export type BylawDraftArticle = {
  chapter?: string | null;
  ord?: number;
  number: string;
  title: string;
  body: string;
};

export async function getClubBylaw(clubId: string, versionId?: string | null) {
  const { data, error } = await getSupabase().rpc("get_club_bylaw", {
    p_club_id: clubId,
    p_version_id: versionId ?? null,
  });
  if (error) throw error;
  return bylawPayload.parse(data ?? { version: null, articles: [] });
}

export async function listBylawVersions(clubId: string) {
  const { data, error } = await getSupabase().rpc("list_bylaw_versions", {
    p_club_id: clubId,
  });
  if (error) throw error;
  return z.array(versionListItem).parse(data ?? []);
}

export async function saveBylawDraft(
  clubId: string,
  articles: BylawDraftArticle[],
  reason: string,
) {
  const { data, error } = await getSupabase().rpc("save_bylaw_draft", {
    p_club_id: clubId,
    p_articles: articles,
    p_reason: reason,
  });
  if (error) throw error;
  return z.string().uuid().parse(data);
}

export async function activateBylaw(versionId: string) {
  const { error } = await getSupabase().rpc("activate_bylaw", {
    p_version_id: versionId,
  });
  if (error) throw error;
}

export async function searchBylaws(clubId: string, query: string) {
  const { data, error } = await getSupabase().rpc("search_bylaws", {
    p_club_id: clubId,
    p_query: query,
  });
  if (error) throw error;
  return z.array(searchHit).parse(data ?? []);
}

export async function parseBylawTextRpc(text: string) {
  const { data, error } = await getSupabase().rpc("parse_bylaw_text", { p_text: text });
  if (error) throw error;
  return z
    .object({
      articles: z.array(
        z.object({
          chapter: z.string().nullable().optional(),
          ord: z.number(),
          number: z.string(),
          title: z.string(),
          body: z.string(),
        }),
      ),
      warnings: z.array(
        z.object({
          code: z.string(),
          articleNumber: z.string().optional(),
        }),
      ),
    })
    .parse(data ?? { articles: [], warnings: [] });
}

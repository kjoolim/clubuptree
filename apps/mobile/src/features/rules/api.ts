import { z } from "zod";

import { getSupabase } from "../../lib/supabase/client";

const sportSchema = z.enum(["golf", "jokgu", "badminton"]);

const searchHitSchema = z.object({
  id: z.string().uuid(),
  source: z.enum(["local", "official"]),
  title: z.string(),
  snippet: z.string(),
  ref_code: z.string().nullable(),
  edition: z.string().nullable(),
  overrides_official: z.boolean(),
});

export type RuleSearchHit = z.infer<typeof searchHitSchema>;
export type RuleSport = z.infer<typeof sportSchema>;
export type RuleSource = RuleSearchHit["source"];

const officialDetailSchema = z.object({
  id: z.string().uuid(),
  ref_code: z.string(),
  title: z.string(),
  summary: z.string(),
  official_url: z.string().nullable(),
  publisher: z.string(),
  edition: z.string(),
  source_official_url: z.string(),
  sport: sportSchema,
});

export type OfficialRuleDetail = z.infer<typeof officialDetailSchema>;

const localDetailSchema = z.object({
  id: z.string().uuid(),
  club_id: z.string().uuid(),
  title: z.string(),
  body: z.string(),
  scope: z.array(z.string()),
  related_article_id: z.string().uuid().nullable(),
  overrides_official: z.boolean(),
  updated_at: z.string(),
  updater_name: z.string().nullable(),
  related_title: z.string().nullable(),
  related_ref_code: z.string().nullable(),
});

export type LocalRuleDetail = z.infer<typeof localDetailSchema>;

const relatedLocalSchema = z.object({
  id: z.string().uuid(),
  title: z.string(),
  overrides_official: z.boolean(),
});

export type RelatedLocalRule = z.infer<typeof relatedLocalSchema>;

/** FR-D02 · 05_API `search_rules` */
export async function searchRules(input: {
  clubId: string;
  query: string;
  sport: RuleSport;
}): Promise<RuleSearchHit[]> {
  const { data, error } = await getSupabase().rpc("search_rules", {
    p_club: input.clubId,
    p_query: input.query,
    p_sport: input.sport,
  });
  if (error) throw error;
  return z.array(searchHitSchema).parse(data ?? []);
}

/** SCR-412 공식 규칙 상세 — rule_articles + rule_sources (P8 SELECT) */
export async function getOfficialRule(id: string): Promise<OfficialRuleDetail | null> {
  const { data, error } = await getSupabase()
    .from("rule_articles")
    .select(
      "id,ref_code,title,summary,official_url,rule_sources!inner(publisher,edition,official_url,sport)",
    )
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const source = Array.isArray(data.rule_sources) ? data.rule_sources[0] : data.rule_sources;
  if (!source) return null;
  return officialDetailSchema.parse({
    id: data.id,
    ref_code: data.ref_code,
    title: data.title,
    summary: data.summary,
    official_url: data.official_url,
    publisher: source.publisher,
    edition: source.edition,
    source_official_url: source.official_url,
    sport: source.sport,
  });
}

/** SCR-412 로컬 규칙 상세 — local_rules (P1 SELECT) */
export async function getLocalRule(id: string, clubId: string): Promise<LocalRuleDetail | null> {
  const { data, error } = await getSupabase()
    .from("local_rules")
    .select(
      "id,club_id,title,body,scope,related_article_id,updated_at,updated_by,rule_articles(title,ref_code)",
    )
    .eq("id", id)
    .eq("club_id", clubId)
    .eq("is_active", true)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;

  let updaterName: string | null = null;
  if (data.updated_by) {
    const { data: member } = await getSupabase()
      .from("club_members")
      .select("display_name")
      .eq("club_id", clubId)
      .eq("user_id", data.updated_by)
      .maybeSingle();
    if (member?.display_name) updaterName = member.display_name;
    else {
      const { data: profile } = await getSupabase()
        .from("profiles")
        .select("nickname")
        .eq("id", data.updated_by)
        .maybeSingle();
      updaterName = profile?.nickname ?? null;
    }
  }

  const related = Array.isArray(data.rule_articles) ? data.rule_articles[0] : data.rule_articles;
  return localDetailSchema.parse({
    id: data.id,
    club_id: data.club_id,
    title: data.title,
    body: data.body,
    scope: data.scope ?? [],
    related_article_id: data.related_article_id,
    overrides_official: Boolean(data.related_article_id),
    updated_at: data.updated_at,
    updater_name: updaterName,
    related_title: related?.title ?? null,
    related_ref_code: related?.ref_code ?? null,
  });
}

/** 공식 조항에 연결된 우리 클럽 로컬 규칙 */
export async function listRelatedLocalRules(
  clubId: string,
  articleId: string,
): Promise<RelatedLocalRule[]> {
  const { data, error } = await getSupabase()
    .from("local_rules")
    .select("id,title,related_article_id")
    .eq("club_id", clubId)
    .eq("related_article_id", articleId)
    .eq("is_active", true)
    .order("title");
  if (error) throw error;
  return z
    .array(relatedLocalSchema)
    .parse(
      (data ?? []).map((row) => ({
        id: row.id,
        title: row.title,
        overrides_official: Boolean(row.related_article_id),
      })),
    );
}

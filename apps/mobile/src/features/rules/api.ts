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

const localValueSchema = z
  .object({ value: z.union([z.number(), z.boolean(), z.string()]) })
  .nullable();

const localDetailSchema = z.object({
  id: z.string().uuid(),
  club_id: z.string().uuid(),
  template_id: z.string().uuid().nullable(),
  title: z.string(),
  body: z.string(),
  value: localValueSchema,
  scope: z.array(z.string()),
  related_article_id: z.string().uuid().nullable(),
  is_active: z.boolean(),
  version: z.number(),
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

const templateSchema = z.object({
  id: z.string().uuid(),
  sport: sportSchema,
  code: z.string(),
  title_key: z.string(),
  value_schema: z.unknown(),
  affects_scoring: z.boolean(),
});

export type LocalRuleTemplate = z.infer<typeof templateSchema>;

const upsertResultSchema = z.object({
  rule_id: z.string().uuid(),
  version: z.number(),
});

const ackResultSchema = z.object({
  acked_version_at: z.string(),
});

const historyRowSchema = z.object({
  id: z.coerce.number(),
  rule_id: z.string().uuid(),
  version: z.number(),
  snapshot: z.unknown(),
  changed_by: z.string().uuid(),
  changed_at: z.string(),
  rule_title: z.string(),
  changer_name: z.string().nullable(),
});

export type LocalRuleHistoryRow = z.infer<typeof historyRowSchema>;

const ackRowSchema = z.object({
  user_id: z.string().uuid(),
  acked_version_at: z.string(),
});

export type LocalRuleAckRow = z.infer<typeof ackRowSchema>;

export type LocalRuleWrite = {
  id?: string;
  template_id?: string | null;
  title: string;
  body: string;
  value?: { value: number | boolean | string } | null;
  scope: string[];
  related_article_id?: string | null;
  is_active?: boolean;
};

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

async function memberName(clubId: string, userId: string | null): Promise<string | null> {
  if (!userId) return null;
  const { data: member } = await getSupabase()
    .from("club_members")
    .select("display_name")
    .eq("club_id", clubId)
    .eq("user_id", userId)
    .maybeSingle();
  if (member?.display_name) return member.display_name;
  const { data: profile } = await getSupabase()
    .from("profiles")
    .select("nickname")
    .eq("id", userId)
    .maybeSingle();
  return profile?.nickname ?? null;
}

function parseLocalValue(raw: unknown): { value: number | boolean | string } | null {
  if (raw === null || raw === undefined) return null;
  const parsed = localValueSchema.safeParse(raw);
  if (parsed.success) return parsed.data;
  if (typeof raw === "number" || typeof raw === "boolean" || typeof raw === "string") {
    return { value: raw };
  }
  return null;
}

/** SCR-412 로컬 규칙 상세 — local_rules (P1 SELECT) */
export async function getLocalRule(
  id: string,
  clubId: string,
  opts?: { includeInactive?: boolean },
): Promise<LocalRuleDetail | null> {
  let q = getSupabase()
    .from("local_rules")
    .select(
      "id,club_id,template_id,title,body,value,scope,related_article_id,is_active,version,updated_at,updated_by,rule_articles(title,ref_code)",
    )
    .eq("id", id)
    .eq("club_id", clubId);
  if (!opts?.includeInactive) q = q.eq("is_active", true);
  const { data, error } = await q.maybeSingle();
  if (error) throw error;
  if (!data) return null;

  const updaterName = await memberName(clubId, data.updated_by);
  const related = Array.isArray(data.rule_articles) ? data.rule_articles[0] : data.rule_articles;
  return localDetailSchema.parse({
    id: data.id,
    club_id: data.club_id,
    template_id: data.template_id ?? null,
    title: data.title,
    body: data.body,
    value: parseLocalValue(data.value),
    scope: data.scope ?? [],
    related_article_id: data.related_article_id,
    is_active: data.is_active ?? true,
    version: data.version ?? 1,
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
  return z.array(relatedLocalSchema).parse(
    (data ?? []).map((row) => ({
      id: row.id,
      title: row.title,
      overrides_official: Boolean(row.related_article_id),
    })),
  );
}

/** FR-D04 템플릿 — local_rule_templates (P8 SELECT) */
export async function listLocalRuleTemplates(sport: RuleSport): Promise<LocalRuleTemplate[]> {
  const { data, error } = await getSupabase()
    .from("local_rule_templates")
    .select("id,sport,code,title_key,value_schema,affects_scoring")
    .eq("sport", sport)
    .order("code");
  if (error) throw error;
  return z.array(templateSchema).parse(data ?? []);
}

/** SCR-413 클럽 로컬 규칙 목록 (P1 SELECT) */
export async function listLocalRules(
  clubId: string,
  opts?: { includeInactive?: boolean },
): Promise<LocalRuleDetail[]> {
  let q = getSupabase()
    .from("local_rules")
    .select(
      "id,club_id,template_id,title,body,value,scope,related_article_id,is_active,version,updated_at,updated_by,rule_articles(title,ref_code)",
    )
    .eq("club_id", clubId)
    .order("updated_at", { ascending: false });
  if (!opts?.includeInactive) q = q.eq("is_active", true);
  const { data, error } = await q;
  if (error) throw error;
  const rows = data ?? [];
  const names = new Map<string, string | null>();
  const result: LocalRuleDetail[] = [];
  for (const row of rows) {
    let updaterName: string | null = null;
    if (row.updated_by) {
      if (!names.has(row.updated_by)) {
        names.set(row.updated_by, await memberName(clubId, row.updated_by));
      }
      updaterName = names.get(row.updated_by) ?? null;
    }
    const related = Array.isArray(row.rule_articles) ? row.rule_articles[0] : row.rule_articles;
    result.push(
      localDetailSchema.parse({
        id: row.id,
        club_id: row.club_id,
        template_id: row.template_id ?? null,
        title: row.title,
        body: row.body,
        value: parseLocalValue(row.value),
        scope: row.scope ?? [],
        related_article_id: row.related_article_id,
        is_active: row.is_active ?? true,
        version: row.version ?? 1,
        overrides_official: Boolean(row.related_article_id),
        updated_at: row.updated_at,
        updater_name: updaterName,
        related_title: related?.title ?? null,
        related_ref_code: related?.ref_code ?? null,
      }),
    );
  }
  return result;
}

/** FR-D03~D05 · 05_API `upsert_local_rule` */
export async function upsertLocalRule(
  clubId: string,
  rule: LocalRuleWrite,
): Promise<{ rule_id: string; version: number }> {
  const { data, error } = await getSupabase().rpc("upsert_local_rule", {
    p_club: clubId,
    p_rule: rule,
  });
  if (error) throw error;
  return upsertResultSchema.parse(data);
}

/** FR-D05 · 05_API `ack_local_rules` */
export async function ackLocalRules(clubId: string): Promise<{ acked_version_at: string }> {
  const { data, error } = await getSupabase().rpc("ack_local_rules", { p_club: clubId });
  if (error) throw error;
  return ackResultSchema.parse(data);
}

/** SCR-414 이력 (P1 SELECT) */
export async function listLocalRuleHistory(clubId: string): Promise<LocalRuleHistoryRow[]> {
  const rules = await listLocalRules(clubId, { includeInactive: true });
  if (rules.length === 0) return [];
  const byId = new Map(rules.map((r) => [r.id, r]));
  const { data, error } = await getSupabase()
    .from("local_rule_history")
    .select("id,rule_id,version,snapshot,changed_by,changed_at")
    .in(
      "rule_id",
      rules.map((r) => r.id),
    )
    .order("changed_at", { ascending: false })
    .limit(80);
  if (error) throw error;
  const names = new Map<string, string | null>();
  const rows: LocalRuleHistoryRow[] = [];
  for (const row of data ?? []) {
    if (!names.has(row.changed_by)) {
      names.set(row.changed_by, await memberName(clubId, row.changed_by));
    }
    rows.push(
      historyRowSchema.parse({
        id: row.id,
        rule_id: row.rule_id,
        version: row.version,
        snapshot: row.snapshot,
        changed_by: row.changed_by,
        changed_at: row.changed_at,
        rule_title: byId.get(row.rule_id)?.title ?? "",
        changer_name: names.get(row.changed_by) ?? null,
      }),
    );
  }
  return rows;
}

/** SCR-414 확인 (P3·P7 SELECT) */
export async function listLocalRuleAcks(clubId: string): Promise<LocalRuleAckRow[]> {
  const { data, error } = await getSupabase()
    .from("local_rule_acks")
    .select("user_id,acked_version_at")
    .eq("club_id", clubId);
  if (error) throw error;
  return z.array(ackRowSchema).parse(data ?? []);
}

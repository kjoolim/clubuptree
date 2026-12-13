import {
  ackRate,
  diffLocalRuleSnapshots,
  localRuleBodyOk,
  localRuleTitleOk,
  localRuleValueOk,
  normalizeLocalRuleScope,
  parseLocalRuleValue,
  parseLocalRuleValueSchema,
  type LocalRuleSnapshot,
  type LocalRuleValueSchema,
} from "@clubuptree/core";

import type { LocalRuleHistoryRow, LocalRuleTemplate, LocalRuleWrite } from "./api";

export function templateSchemaOf(template: LocalRuleTemplate): LocalRuleValueSchema | null {
  return parseLocalRuleValueSchema(template.value_schema);
}

export function canSaveLocalRule(
  draft: LocalRuleWrite,
  schema: LocalRuleValueSchema | null,
): boolean {
  if (!localRuleTitleOk(draft.title) || !localRuleBodyOk(draft.body)) return false;
  if (normalizeLocalRuleScope(draft.scope).length === 0) return false;
  if (schema && !localRuleValueOk(schema, draft.value ?? null)) return false;
  return true;
}

export function snapshotFromUnknown(raw: unknown): LocalRuleSnapshot | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const row = raw as Record<string, unknown>;
  const title = typeof row.title === "string" ? row.title : "";
  const body = typeof row.body === "string" ? row.body : "";
  const scope = Array.isArray(row.scope) ? row.scope.map(String) : [];
  return {
    title,
    body,
    value: parseLocalRuleValue(row.value),
    scope: normalizeLocalRuleScope(scope),
    related_article_id: typeof row.related_article_id === "string" ? row.related_article_id : null,
    is_active: row.is_active !== false,
    template_id: typeof row.template_id === "string" ? row.template_id : null,
  };
}

export function historyDiffs(rows: readonly LocalRuleHistoryRow[], ruleId: string) {
  const mine = rows
    .filter((r) => r.rule_id === ruleId)
    .slice()
    .sort((a, b) => b.version - a.version);
  const latest = mine[0] ? snapshotFromUnknown(mine[0].snapshot) : null;
  const prev = mine[1] ? snapshotFromUnknown(mine[1].snapshot) : null;
  if (!latest) return { latest: null, prev: null, diffs: [] };
  return { latest, prev, diffs: diffLocalRuleSnapshots(prev, latest) };
}

export function ackSummary(
  acks: readonly { acked_version_at: string }[],
  lastChangedAt: string | null,
  memberCount: number,
): { acked: number; total: number; pct: number } {
  const total = Math.max(0, memberCount);
  if (!lastChangedAt || total === 0) return { acked: 0, total, pct: 0 };
  const last = Date.parse(lastChangedAt);
  const acked = acks.filter((a) => Date.parse(a.acked_version_at) >= last).length;
  return { acked, total, pct: ackRate(acked, total) };
}

export function hasAckedSince(
  acks: readonly { user_id: string; acked_version_at: string }[],
  userId: string | null,
  lastChangedAt: string | null,
): boolean {
  if (!userId || !lastChangedAt) return false;
  const last = Date.parse(lastChangedAt);
  return acks.some((a) => a.user_id === userId && Date.parse(a.acked_version_at) >= last);
}

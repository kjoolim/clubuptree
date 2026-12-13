import {
  DEFAULT_RULE_SYNONYMS,
  normalizeRuleQuery,
  type RuleSport,
} from "@clubuptree/core";

import { deviceTimeZone, utcToZoned } from "../../lib/datetime";
import type { RuleSearchHit, RuleSource } from "./api";

export type RuleFilter = "all" | "local" | "official";

export type SynonymHint = {
  raw: string;
  canonical: string;
};

/** 종목별 자주 찾는 검색어 (SCR-411 검색 전) */
export const POPULAR_QUERIES: Record<RuleSport, readonly string[]> = {
  golf: ["오비", "멀리건", "해저드", "잠정구", "언플레이어블"],
  jokgu: ["서브", "터치", "네트", "득점", "세트"],
  badminton: ["서브", "득점", "코트"],
};

export function prepareSynonymHint(
  raw: string,
  sport: RuleSport,
): SynonymHint | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const prepared = normalizeRuleQuery(trimmed, DEFAULT_RULE_SYNONYMS, sport);
  if (!prepared.viaSynonym) return null;
  return { raw: trimmed, canonical: prepared.query };
}

export function filterHits(
  hits: readonly RuleSearchHit[],
  filter: RuleFilter,
): RuleSearchHit[] {
  if (filter === "all") return [...hits];
  return hits.filter((h) => h.source === filter);
}

export function countBySource(hits: readonly RuleSearchHit[]): {
  all: number;
  local: number;
  official: number;
} {
  let local = 0;
  let official = 0;
  for (const h of hits) {
    if (h.source === "local") local += 1;
    else official += 1;
  }
  return { all: hits.length, local, official };
}

export function officialMetaLine(hit: {
  edition: string | null;
  ref_code: string | null;
  publisher?: string | null;
}): string {
  const parts: string[] = [];
  if (hit.publisher && hit.edition) parts.push(`${hit.publisher} ${hit.edition}`);
  else if (hit.edition) parts.push(hit.edition);
  if (hit.ref_code) parts.push(hit.ref_code);
  return parts.join(" · ");
}

/** '11월 3일' / 'Nov 3' (수정일 한 줄용) */
export function formatRuleUpdatedDay(iso: string, locale: string, timeZone = deviceTimeZone()): string {
  const { date } = utcToZoned(iso, timeZone);
  const [y, mo, d] = date.split("-").map(Number);
  if (!y || !mo || !d) return "";
  const at = new Date(Date.UTC(y, mo - 1, d, 12));
  if (locale.startsWith("ko")) return `${mo}월 ${d}일`;
  return new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
  }).format(at);
}

export function scopeLabelKeys(scope: readonly string[]): string[] {
  const keys: string[] = [];
  for (const s of scope) {
    if (s === "all" || s === "screen" || s === "field" || s === "tournament" || s === "regular") {
      keys.push(`rules.scope.${s}`);
    }
  }
  return keys.length > 0 ? keys : ["rules.scope.all"];
}

export function detailHref(id: string, source: RuleSource): string {
  return `/rules/${id}?source=${source}`;
}

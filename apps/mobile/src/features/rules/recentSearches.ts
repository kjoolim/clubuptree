import { keyValueStore } from "../../lib/platform/keyValueStore";

const MAX = 8;

function key(clubId: string): string {
  return `clubuptree:ruleRecent:${clubId}`;
}

export async function loadRecentSearches(clubId: string): Promise<string[]> {
  const raw = await keyValueStore.getItem(key(clubId));
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((x): x is string => typeof x === "string" && x.trim().length > 0).slice(0, MAX);
  } catch {
    return [];
  }
}

export async function pushRecentSearch(clubId: string, query: string): Promise<string[]> {
  const q = query.trim();
  if (!q) return loadRecentSearches(clubId);
  const prev = await loadRecentSearches(clubId);
  const next = [q, ...prev.filter((x) => x !== q)].slice(0, MAX);
  await keyValueStore.setItem(key(clubId), JSON.stringify(next));
  return next;
}

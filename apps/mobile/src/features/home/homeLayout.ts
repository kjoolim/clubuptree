import { z } from "zod";

/** home_layouts.blocks 키 — DB는 ranking_top, 화면·문서는 ranking_top3 (02_IA §5, FR-E02) */
export const HOME_BLOCK_KEYS = [
  "next_event",
  "pinned_notice",
  "ranking_top3",
  "activity_feed",
  "hall_of_fame",
  "gallery",
  "rules_shortcut",
  "dues_status",
  "custom_text",
] as const;

export type HomeBlockKey = (typeof HOME_BLOCK_KEYS)[number];

export type HomeBlock = {
  key: HomeBlockKey;
  enabled: boolean;
  ord: number;
  config: { text?: string };
};

const blockSchema = z.object({
  key: z.string(),
  enabled: z.boolean(),
  ord: z.number(),
  config: z.record(z.string(), z.unknown()).optional(),
});

/** 화면 기본 순서(event_first) — DB 없을 때 */
export const DEFAULT_HOME_BLOCKS: HomeBlockKey[] = [
  "next_event",
  "pinned_notice",
  "gallery",
  "ranking_top3",
  "activity_feed",
  "rules_shortcut",
  "dues_status",
];

const DEFAULT_EDITOR_BLOCKS: HomeBlock[] = [
  { key: "next_event", enabled: true, ord: 1, config: {} },
  { key: "pinned_notice", enabled: true, ord: 2, config: {} },
  { key: "gallery", enabled: true, ord: 3, config: {} },
  { key: "ranking_top3", enabled: true, ord: 4, config: {} },
  { key: "activity_feed", enabled: true, ord: 5, config: {} },
  { key: "rules_shortcut", enabled: true, ord: 6, config: {} },
  { key: "dues_status", enabled: true, ord: 7, config: {} },
  { key: "hall_of_fame", enabled: false, ord: 8, config: {} },
  { key: "custom_text", enabled: false, ord: 9, config: {} },
];

export function normalizeKey(key: string): HomeBlockKey | null {
  if (key === "ranking_top" || key === "ranking_top3") return "ranking_top3";
  if ((HOME_BLOCK_KEYS as readonly string[]).includes(key)) return key as HomeBlockKey;
  return null;
}

/** DB 저장 키 (ranking_top3 → ranking_top) */
export function toDbKey(key: HomeBlockKey): string {
  return key === "ranking_top3" ? "ranking_top" : key;
}

/** FR-E03 / SCR-101: published blocks 순서로 켜진 홈 블록만 */
export function orderHomeBlocks(raw: unknown): HomeBlockKey[] {
  const parsed = z.array(blockSchema).safeParse(raw);
  if (!parsed.success) return DEFAULT_HOME_BLOCKS;
  const ordered = parsed.data
    .filter((b) => b.enabled)
    .sort((a, b) => a.ord - b.ord)
    .map((b) => normalizeKey(b.key))
    .filter((k): k is HomeBlockKey => k != null);
  return ordered.length > 0 ? ordered : DEFAULT_HOME_BLOCKS;
}

/** SCR-106 편집기: 9종 모두, 누락 키는 꺼진 채로 뒤에 */
export function parseEditorBlocks(raw: unknown): HomeBlock[] {
  const parsed = z.array(blockSchema).safeParse(raw);
  if (!parsed.success) return DEFAULT_EDITOR_BLOCKS.map((b) => ({ ...b, config: { ...b.config } }));

  const byKey = new Map<HomeBlockKey, HomeBlock>();
  for (const row of [...parsed.data].sort((a, b) => a.ord - b.ord)) {
    const key = normalizeKey(row.key);
    if (!key || byKey.has(key)) continue;
    const text =
      key === "custom_text" && typeof row.config?.text === "string" ? row.config.text : undefined;
    byKey.set(key, {
      key,
      enabled: row.enabled,
      ord: byKey.size + 1,
      config: text != null ? { text } : {},
    });
  }
  for (const key of HOME_BLOCK_KEYS) {
    if (!byKey.has(key)) {
      byKey.set(key, { key, enabled: false, ord: byKey.size + 1, config: {} });
    }
  }
  return [...byKey.values()].sort((a, b) => a.ord - b.ord).map((b, i) => ({ ...b, ord: i + 1 }));
}

export function moveBlock(blocks: HomeBlock[], index: number, dir: -1 | 1): HomeBlock[] {
  const next = index + dir;
  if (next < 0 || next >= blocks.length) return blocks;
  const copy = [...blocks];
  const tmp = copy[index]!;
  copy[index] = copy[next]!;
  copy[next] = tmp;
  return copy.map((b, i) => ({ ...b, ord: i + 1 }));
}

export function blocksForSave(blocks: HomeBlock[]): unknown[] {
  return blocks.map((b, i) => ({
    key: toDbKey(b.key),
    enabled: b.enabled,
    ord: i + 1,
    config: b.key === "custom_text" ? { text: b.config.text ?? "" } : {},
  }));
}

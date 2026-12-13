import { z } from "zod";

/** home_layouts.blocks 키 — DB는 ranking_top, 화면·문서는 ranking_top3 */
export type HomeBlockKey = "next_event" | "pinned_notice" | "ranking_top3" | "rules_shortcut";

const blockSchema = z.object({
  key: z.string(),
  enabled: z.boolean(),
  ord: z.number(),
  config: z.record(z.string(), z.unknown()).optional(),
});

export const DEFAULT_HOME_BLOCKS: HomeBlockKey[] = [
  "next_event",
  "pinned_notice",
  "ranking_top3",
  "rules_shortcut",
];

function normalizeKey(key: string): HomeBlockKey | null {
  if (key === "next_event" || key === "pinned_notice" || key === "rules_shortcut") return key;
  if (key === "ranking_top" || key === "ranking_top3") return "ranking_top3";
  return null;
}

/** FR-E03 / SCR-101: published blocks 순서로 켜진 홈 블록만 (구현된 키만) */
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

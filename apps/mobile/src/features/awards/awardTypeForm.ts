import { z } from 'zod';

/** FR-H01 저장 스키마: award_types.criteria */
export const awardRankCriteriaSchema = z
  .object({
    metric: z.enum(['gross', 'net']),
    rank: z.number().int().min(1).max(99),
  })
  .passthrough();

export const awardStatCriteriaSchema = z
  .object({
    stat: z.string().trim().min(1),
    order: z.enum(['asc', 'desc']).default('desc'),
  })
  .passthrough();

export const awardManualCriteriaSchema = z.object({}).passthrough();

export const awardCriteriaByMethod = {
  rank: awardRankCriteriaSchema,
  stat: awardStatCriteriaSchema,
  manual: awardManualCriteriaSchema,
} as const;

/** FR-H02 저장 스키마: award_types.dedupe */
export const awardDedupeSchema = z
  .object({
    max_per_event: z.number().int().min(1).max(99).optional(),
    same_award_cooldown: z
      .object({
        unit: z.enum(['months', 'days', 'season', 'year']),
        value: z.number().int().min(1).max(3650).optional(),
      })
      .passthrough()
      .optional(),
    group_once_per_event: z.boolean().optional(),
    max_per_year: z.number().int().min(1).max(99).optional(),
  })
  .passthrough();

export type AwardCriteriaValue = Record<string, unknown>;
export type AwardDedupeValue = z.infer<typeof awardDedupeSchema>;
export type AwardMethod = 'rank' | 'stat' | 'manual';
export type AwardMetric = 'gross' | 'net';
export type AwardOrder = 'asc' | 'desc';
export type AwardCooldownUnit = 'months' | 'days' | 'season' | 'year';

export type AwardTypeFormDraft = {
  metric: AwardMetric;
  rank: string;
  stat: string;
  order: AwardOrder;
  maxPerEvent: string;
  cooldownOn: boolean;
  cooldownUnit: AwardCooldownUnit;
  cooldownValue: string;
  groupOnce: boolean;
  maxPerYear: string;
};

export const DEFAULT_AWARD_CRITERIA = { metric: 'net' as const, rank: 1 };
export const DEFAULT_AWARD_DEDUPE = { max_per_event: 1 };

export type AwardPresetId =
  | 'medalist'
  | 'net1'
  | 'net2'
  | 'net3'
  | 'longest'
  | 'nearest'
  | 'mostBirdies'
  | 'lucky'
  | 'attendance';

export type AwardPreset = {
  id: AwardPresetId;
  nameKey: string;
  method: AwardMethod;
  priority: number;
  groupKey: string;
  criteria: AwardCriteriaValue;
  dedupe: AwardDedupeValue;
};

export const AWARD_TYPE_PRESETS: AwardPreset[] = [
  {
    id: 'medalist',
    nameKey: 'awards.types.presetMedalist',
    method: 'rank',
    priority: 10,
    groupKey: 'main',
    criteria: { metric: 'gross', rank: 1 },
    dedupe: { max_per_event: 1, group_once_per_event: true },
  },
  {
    id: 'net1',
    nameKey: 'awards.types.presetNet1',
    method: 'rank',
    priority: 20,
    groupKey: 'main',
    criteria: { metric: 'net', rank: 1 },
    dedupe: { max_per_event: 1, group_once_per_event: true },
  },
  {
    id: 'net2',
    nameKey: 'awards.types.presetNet2',
    method: 'rank',
    priority: 21,
    groupKey: 'main',
    criteria: { metric: 'net', rank: 2 },
    dedupe: { max_per_event: 1, group_once_per_event: true },
  },
  {
    id: 'net3',
    nameKey: 'awards.types.presetNet3',
    method: 'rank',
    priority: 22,
    groupKey: 'main',
    criteria: { metric: 'net', rank: 3 },
    dedupe: { max_per_event: 1, group_once_per_event: true },
  },
  {
    id: 'longest',
    nameKey: 'awards.types.presetLongest',
    method: 'manual',
    priority: 30,
    groupKey: '',
    criteria: {},
    dedupe: { max_per_event: 1 },
  },
  {
    id: 'nearest',
    nameKey: 'awards.types.presetNearest',
    method: 'manual',
    priority: 31,
    groupKey: '',
    criteria: {},
    dedupe: { max_per_event: 1 },
  },
  {
    id: 'mostBirdies',
    nameKey: 'awards.types.presetMostBirdies',
    method: 'stat',
    priority: 40,
    groupKey: '',
    criteria: { stat: 'birdies', order: 'desc' },
    dedupe: { max_per_event: 1 },
  },
  {
    id: 'lucky',
    nameKey: 'awards.types.presetLucky',
    method: 'manual',
    priority: 50,
    groupKey: '',
    criteria: {},
    dedupe: { max_per_event: 1 },
  },
  {
    id: 'attendance',
    nameKey: 'awards.types.presetAttendance',
    method: 'manual',
    priority: 60,
    groupKey: '',
    criteria: {},
    dedupe: { max_per_event: 1, max_per_year: 1 },
  },
];

export function defaultAwardFormDraft(): AwardTypeFormDraft {
  return criteriaDedupeToDraft(DEFAULT_AWARD_CRITERIA, DEFAULT_AWARD_DEDUPE);
}

function numOrEmpty(raw: unknown): string {
  if (typeof raw === 'number' && Number.isFinite(raw)) return String(raw);
  if (typeof raw === 'string' && raw.trim() !== '' && Number.isFinite(Number(raw))) {
    return String(Number(raw));
  }
  return '';
}

export function criteriaDedupeToDraft(
  criteria: unknown,
  dedupe: unknown,
): AwardTypeFormDraft {
  const c = criteria && typeof criteria === 'object' ? (criteria as Record<string, unknown>) : {};
  const d = awardDedupeSchema.safeParse(dedupe);
  const dedupeValue = d.success ? d.data : {};
  const metric = c.metric === 'gross' ? 'gross' : 'net';
  const order = c.order === 'asc' ? 'asc' : 'desc';
  return {
    metric,
    rank: numOrEmpty(c.rank) || '1',
    stat: typeof c.stat === 'string' ? c.stat : 'birdies',
    order,
    maxPerEvent: numOrEmpty(dedupeValue.max_per_event),
    cooldownOn: Boolean(dedupeValue.same_award_cooldown),
    cooldownUnit: dedupeValue.same_award_cooldown?.unit ?? 'months',
    cooldownValue: numOrEmpty(dedupeValue.same_award_cooldown?.value),
    groupOnce: Boolean(dedupeValue.group_once_per_event),
    maxPerYear: numOrEmpty(dedupeValue.max_per_year),
  };
}

function parseOptionalInt(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (!/^\d+$/.test(trimmed)) return undefined;
  return Number(trimmed);
}

export function draftToCriteria(method: AwardMethod, draft: AwardTypeFormDraft): AwardCriteriaValue {
  if (method === 'rank') {
    return awardRankCriteriaSchema.parse({
      metric: draft.metric,
      rank: parseOptionalInt(draft.rank),
    });
  }
  if (method === 'stat') {
    return awardStatCriteriaSchema.parse({
      stat: draft.stat.trim(),
      order: draft.order,
    });
  }
  return {};
}

export function draftToDedupe(draft: AwardTypeFormDraft): AwardDedupeValue {
  const next: AwardDedupeValue = {};
  const maxPerEvent = parseOptionalInt(draft.maxPerEvent);
  if (maxPerEvent != null) next.max_per_event = maxPerEvent;
  if (draft.cooldownOn) {
    const value = parseOptionalInt(draft.cooldownValue);
    next.same_award_cooldown = {
      unit: draft.cooldownUnit,
      ...(draft.cooldownUnit === 'months' || draft.cooldownUnit === 'days'
        ? { value: value ?? Number.NaN }
        : {}),
    };
  }
  if (draft.groupOnce) next.group_once_per_event = true;
  const maxPerYear = parseOptionalInt(draft.maxPerYear);
  if (maxPerYear != null) next.max_per_year = maxPerYear;
  return awardDedupeSchema.parse(next);
}

export function parseAwardCriteriaJson(method: AwardMethod, raw: string): AwardCriteriaValue {
  const parsed: unknown = JSON.parse(raw);
  return awardCriteriaByMethod[method].parse(parsed);
}

export function parseAwardDedupeJson(raw: string): AwardDedupeValue {
  const parsed: unknown = JSON.parse(raw);
  return awardDedupeSchema.parse(parsed);
}

export function objectToJson(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

export function isAwardFormError(err: unknown): boolean {
  return err instanceof SyntaxError || err instanceof z.ZodError;
}

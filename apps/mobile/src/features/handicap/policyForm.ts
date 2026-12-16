import { z } from 'zod';

/** FR-B16 저장 스키마: handicap_policies.rules */
export const handicapRuleWhenSchema = z
  .object({
    age_gte: z.number().int().min(0).max(120).optional(),
    age_lt: z.number().int().min(0).max(120).optional(),
    gender: z.enum(['male', 'female', 'other']).optional(),
    tag: z.string().trim().min(1).optional(),
  })
  .passthrough()
  .refine(
    (when) =>
      when.age_gte != null || when.age_lt != null || when.gender != null || Boolean(when.tag),
    { message: 'when_required' },
  );

export const handicapRuleSchema = z
  .object({
    id: z.string().trim().min(1),
    label: z.string().trim().min(1),
    when: handicapRuleWhenSchema,
    adjust: z.discriminatedUnion('op', [
      z.object({ op: z.literal('add'), value: z.number().finite() }).passthrough(),
      z.object({ op: z.literal('set'), value: z.number().finite() }).passthrough(),
    ]),
  })
  .passthrough();

export const handicapRulesSchema = z.array(handicapRuleSchema);

export type HandicapRuleValue = z.infer<typeof handicapRuleSchema>;

export type HandicapGender = '' | 'male' | 'female' | 'other';

export type HandicapRuleDraft = {
  key: string;
  id: string;
  label: string;
  ageGte: string;
  ageLt: string;
  gender: HandicapGender;
  tag: string;
  op: 'add' | 'set';
  value: string;
};

export const DEFAULT_HANDICAP_RULES: HandicapRuleValue[] = [
  { id: 'r60', label: '60세 이상', when: { age_gte: 60 }, adjust: { op: 'add', value: 2 } },
  { id: 'r70', label: '70세 이상', when: { age_gte: 70 }, adjust: { op: 'add', value: 4 } },
  { id: 'rf', label: '여성', when: { gender: 'female' }, adjust: { op: 'add', value: 5 } },
];

export const HANDICAP_RULE_PRESETS: HandicapRuleValue[] = [
  ...DEFAULT_HANDICAP_RULES,
  { id: 'new', label: '신입', when: { tag: '신입' }, adjust: { op: 'set', value: 20 } },
  { id: 'senior', label: '시니어', when: { tag: '시니어' }, adjust: { op: 'add', value: 3 } },
];

function numOrEmpty(raw: unknown): string {
  if (typeof raw === 'number' && Number.isFinite(raw)) return String(raw);
  if (typeof raw === 'string' && raw.trim() !== '' && Number.isFinite(Number(raw))) {
    return String(Number(raw));
  }
  return '';
}

export function ruleToDraft(rule: HandicapRuleValue, key = rule.id): HandicapRuleDraft {
  const gender = rule.when.gender;
  return {
    key,
    id: rule.id,
    label: rule.label,
    ageGte: numOrEmpty(rule.when.age_gte),
    ageLt: numOrEmpty(rule.when.age_lt),
    gender: gender === 'male' || gender === 'female' || gender === 'other' ? gender : '',
    tag: typeof rule.when.tag === 'string' ? rule.when.tag : '',
    op: rule.adjust.op,
    value: numOrEmpty(rule.adjust.value),
  };
}

export function rulesToDrafts(rules: unknown): HandicapRuleDraft[] {
  const parsed = handicapRulesSchema.safeParse(rules);
  const list = parsed.success ? parsed.data : DEFAULT_HANDICAP_RULES;
  return list.map((rule, i) => ruleToDraft(rule, `${rule.id}-${i}`));
}

export function nextRuleId(existing: { id: string }[]): string {
  const ids = new Set(existing.map((r) => r.id));
  let n = existing.length + 1;
  while (ids.has(`r${n}`)) n += 1;
  return `r${n}`;
}

export function emptyRuleDraft(existing: HandicapRuleDraft[]): HandicapRuleDraft {
  const id = nextRuleId(existing);
  return {
    key: `${id}-${existing.length}`,
    id,
    label: '',
    ageGte: '',
    ageLt: '',
    gender: '',
    tag: '',
    op: 'add',
    value: '0',
  };
}

function parseOptionalInt(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (!/^-?\d+$/.test(trimmed)) return undefined;
  return Number(trimmed);
}

function parseNumber(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (!/^-?\d+(\.\d+)?$/.test(trimmed)) return undefined;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : undefined;
}

export function draftToRule(draft: HandicapRuleDraft): HandicapRuleValue {
  const when: HandicapRuleValue['when'] = {};
  const ageGte = parseOptionalInt(draft.ageGte);
  const ageLt = parseOptionalInt(draft.ageLt);
  if (ageGte != null) when.age_gte = ageGte;
  if (ageLt != null) when.age_lt = ageLt;
  if (draft.gender) when.gender = draft.gender;
  const tag = draft.tag.trim();
  if (tag) when.tag = tag;
  const value = parseNumber(draft.value);
  return {
    id: draft.id.trim(),
    label: draft.label.trim(),
    when,
    adjust: { op: draft.op, value: value ?? Number.NaN },
  };
}

export function draftsToRules(drafts: HandicapRuleDraft[]): HandicapRuleValue[] {
  return handicapRulesSchema.parse(drafts.map(draftToRule));
}

export function parseHandicapRulesJson(raw: string): HandicapRuleValue[] {
  const parsed: unknown = JSON.parse(raw);
  return handicapRulesSchema.parse(parsed);
}

export function rulesToJson(rules: HandicapRuleValue[]): string {
  return JSON.stringify(rules, null, 2);
}

export function isHandicapFormError(err: unknown): boolean {
  return err instanceof SyntaxError || err instanceof z.ZodError;
}

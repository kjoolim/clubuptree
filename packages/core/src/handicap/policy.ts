/** FR-B16 조건별 핸디 정책 순수 계산 */

export type HandicapPolicyBase = 'club_screen' | 'club_field' | 'fixed' | 'recent_avg';
export type HandicapCombine = 'sum' | 'best_one';
export type HandicapRounding = 'round' | 'floor' | 'ceil' | 'one_decimal';
export type AgeBasis = 'year_end' | 'event_date';

export type HandicapRuleWhen = {
  age_gte?: number;
  age_lt?: number;
  gender?: 'male' | 'female' | 'other';
  tag?: string;
};

export type HandicapRuleAdjust =
  | { op: 'add'; value: number }
  | { op: 'set'; value: number };

export type HandicapRule = {
  id: string;
  label: string;
  when: HandicapRuleWhen;
  adjust: HandicapRuleAdjust;
};

export type HandicapPolicy = {
  base: HandicapPolicyBase;
  recentN?: number;
  rules: HandicapRule[];
  combine: HandicapCombine;
  minValue: number;
  maxValue: number;
  rounding: HandicapRounding;
  ageBasis: AgeBasis;
};

export type HandicapMemberInput = {
  birthYear?: number | null;
  birthMonth?: number | null;
  birthDay?: number | null;
  gender?: 'male' | 'female' | 'other' | null;
  tags?: string[];
  clubHandicapScreen?: number | null;
  clubHandicapField?: number | null;
  fixedHandicap?: number | null;
  recentAvgHandicap?: number | null;
};

export type AppliedHandicapRule = {
  rule_id: string;
  label: string;
  delta: number;
};

export type HandicapComputeResult = {
  baseValue: number;
  applied: AppliedHandicapRule[];
  finalValue: number;
  warnings: string[];
};

export type HandicapComputeContext = {
  /** age_basis=event_date일 때 기준일 (대회 시작일 등) */
  referenceDate?: Date | string;
};

const AGE_WARNING = '나이 정보 없음';

function parseRefDate(ctx: HandicapComputeContext): Date {
  if (ctx.referenceDate instanceof Date) return ctx.referenceDate;
  if (typeof ctx.referenceDate === 'string') return new Date(ctx.referenceDate);
  return new Date();
}

/** 만 나이 (생일 월·일 없으면 1월 1일) */
export function computeAge(
  member: HandicapMemberInput,
  ageBasis: AgeBasis,
  ctx: HandicapComputeContext = {},
): number | null {
  if (member.birthYear == null) return null;
  const birthMonth = member.birthMonth ?? 1;
  const birthDay = member.birthDay ?? 1;
  const ref = parseRefDate(ctx);
  let compare: Date;
  if (ageBasis === 'year_end') {
    compare = new Date(Date.UTC(ref.getUTCFullYear(), 11, 31));
  } else {
    compare = ref;
  }
  let age = compare.getUTCFullYear() - member.birthYear;
  const hadBirthday =
    compare.getUTCMonth() + 1 > birthMonth ||
    (compare.getUTCMonth() + 1 === birthMonth && compare.getUTCDate() >= birthDay);
  if (!hadBirthday) age -= 1;
  return age;
}

function ruleNeedsAge(when: HandicapRuleWhen): boolean {
  return when.age_gte != null || when.age_lt != null;
}

function ruleMatches(
  rule: HandicapRule,
  member: HandicapMemberInput,
  policy: HandicapPolicy,
  ctx: HandicapComputeContext,
  warnings: string[],
): boolean {
  const { when } = rule;
  if (ruleNeedsAge(when)) {
    const age = computeAge(member, policy.ageBasis, ctx);
    if (age == null) {
      if (!warnings.includes(AGE_WARNING)) warnings.push(AGE_WARNING);
      return false;
    }
    if (when.age_gte != null && age < when.age_gte) return false;
    if (when.age_lt != null && age >= when.age_lt) return false;
  }
  if (when.gender != null && member.gender !== when.gender) return false;
  if (when.tag != null) {
    const tags = member.tags ?? [];
    if (!tags.includes(when.tag)) return false;
  }
  return true;
}

function resolveBaseValue(policy: HandicapPolicy, member: HandicapMemberInput): number {
  switch (policy.base) {
    case 'club_screen':
      return member.clubHandicapScreen ?? 0;
    case 'club_field':
      return member.clubHandicapField ?? 0;
    case 'fixed':
      return member.fixedHandicap ?? 0;
    case 'recent_avg':
      return member.recentAvgHandicap ?? 0;
    default:
      return 0;
  }
}

function applyRounding(value: number, rounding: HandicapRounding): number {
  switch (rounding) {
    case 'floor':
      return Math.floor(value);
    case 'ceil':
      return Math.ceil(value);
    case 'one_decimal':
      return Math.round(value * 10) / 10;
    case 'round':
    default:
      return Math.round(value);
  }
}

export function computeMemberHandicap(
  policy: HandicapPolicy,
  member: HandicapMemberInput,
  ctx: HandicapComputeContext = {},
): HandicapComputeResult {
  const warnings: string[] = [];
  let baseValue = resolveBaseValue(policy, member);
  const matched = policy.rules.filter((r) => ruleMatches(r, member, policy, ctx, warnings));

  const setRules = matched.filter((r) => r.adjust.op === 'set');
  if (setRules.length > 0) {
    baseValue = setRules[0]!.adjust.value;
  }

  const addRules = matched.filter((r) => r.adjust.op === 'add');
  let addTotal = 0;
  const applied: AppliedHandicapRule[] = [];

  if (setRules.length > 0) {
    const sr = setRules[0]!;
    applied.push({
      rule_id: sr.id,
      label: sr.label,
      delta: sr.adjust.value - resolveBaseValue(policy, member),
    });
  }

  if (addRules.length > 0) {
    if (policy.combine === 'best_one') {
      const best = addRules.reduce((a, b) =>
        a.adjust.value >= b.adjust.value ? a : b,
      );
      addTotal = best.adjust.value;
      applied.push({ rule_id: best.id, label: best.label, delta: best.adjust.value });
    } else {
      for (const r of addRules) {
        addTotal += r.adjust.value;
        applied.push({ rule_id: r.id, label: r.label, delta: r.adjust.value });
      }
    }
  }

  let raw = baseValue + addTotal;
  raw = Math.min(policy.maxValue, Math.max(policy.minValue, raw));
  const finalValue = applyRounding(raw, policy.rounding);

  return { baseValue: resolveBaseValue(policy, member), applied, finalValue, warnings };
}

/** TC 벡터용 기본 정책 (08 §3.6-1) */
export function standardTestPolicy(overrides: Partial<HandicapPolicy> = {}): HandicapPolicy {
  return {
    base: 'club_screen',
    rules: [],
    combine: 'best_one',
    minValue: 0,
    maxValue: 36,
    rounding: 'round',
    ageBasis: 'year_end',
    ...overrides,
  };
}
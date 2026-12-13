/**
 * 로컬 규칙 값·적용 범위·이력 비교 (T-062, FR-D03~D05).
 * RPC `upsert_local_rule` 과 같은 제약을 순수 함수로 둔다.
 */

export const LOCAL_RULE_SCOPES = ["all", "screen", "field", "tournament", "regular"] as const;

export type LocalRuleScope = (typeof LOCAL_RULE_SCOPES)[number];

export type LocalRuleValueSchema = {
  type: "int" | "bool" | "text";
  min?: number;
  max?: number;
  unit?: string;
};

export type LocalRuleValue = { value: number | boolean | string };

export type LocalRuleSnapshot = {
  title: string;
  body: string;
  value: LocalRuleValue | null;
  scope: readonly string[];
  related_article_id: string | null;
  is_active: boolean;
  template_id: string | null;
};

export type LocalRuleDiff = {
  field: keyof LocalRuleSnapshot;
  before: string;
  after: string;
};

const SCOPE_SET = new Set<string>(LOCAL_RULE_SCOPES);
const TITLE_MAX = 80;
const BODY_MAX = 4000;
const TEXT_VALUE_MAX = 80;

export function isLocalRuleScope(value: string): value is LocalRuleScope {
  return SCOPE_SET.has(value);
}

/** 'all'이 있으면 전체만. 그 외는 허용 값만 중복 없이 고정 순서로. */
export function normalizeLocalRuleScope(scope: readonly string[]): LocalRuleScope[] {
  const picked = new Set<LocalRuleScope>();
  for (const item of scope) {
    if (item === "all") return ["all"];
    if (isLocalRuleScope(item)) picked.add(item);
  }
  if (picked.size === 0) return ["all"];
  return LOCAL_RULE_SCOPES.filter((s) => s !== "all" && picked.has(s));
}

export function parseLocalRuleValueSchema(raw: unknown): LocalRuleValueSchema | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const type = (raw as { type?: unknown }).type;
  if (type !== "int" && type !== "bool" && type !== "text") return null;
  const schema: LocalRuleValueSchema = { type };
  const min = (raw as { min?: unknown }).min;
  const max = (raw as { max?: unknown }).max;
  const unit = (raw as { unit?: unknown }).unit;
  if (typeof min === "number" && Number.isFinite(min)) schema.min = min;
  if (typeof max === "number" && Number.isFinite(max)) schema.max = max;
  if (typeof unit === "string" && unit.length > 0 && unit.length <= 8) schema.unit = unit;
  return schema;
}

export function defaultLocalRuleValue(schema: LocalRuleValueSchema): LocalRuleValue {
  if (schema.type === "bool") return { value: false };
  if (schema.type === "text") return { value: "" };
  return { value: schema.min ?? 0 };
}

export function parseLocalRuleValue(raw: unknown): LocalRuleValue | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "number" || typeof raw === "boolean" || typeof raw === "string") {
    return { value: raw };
  }
  if (typeof raw !== "object" || Array.isArray(raw)) return null;
  if (!("value" in raw)) return null;
  const value = (raw as { value: unknown }).value;
  if (typeof value !== "number" && typeof value !== "boolean" && typeof value !== "string") {
    return null;
  }
  return { value };
}

export function localRuleValueOk(schema: LocalRuleValueSchema, raw: unknown): boolean {
  const parsed = parseLocalRuleValue(raw);
  if (!parsed) return false;
  if (schema.type === "bool") return typeof parsed.value === "boolean";
  if (schema.type === "text") {
    return (
      typeof parsed.value === "string" &&
      parsed.value.length >= 1 &&
      parsed.value.length <= TEXT_VALUE_MAX
    );
  }
  if (typeof parsed.value !== "number" || !Number.isInteger(parsed.value)) return false;
  const min = schema.min ?? parsed.value;
  const max = schema.max ?? parsed.value;
  return parsed.value >= min && parsed.value <= max;
}

export function localRuleTitleOk(title: string): boolean {
  const trimmed = title.trim();
  return trimmed.length >= 1 && trimmed.length <= TITLE_MAX;
}

export function localRuleBodyOk(body: string): boolean {
  const trimmed = body.trim();
  return trimmed.length >= 1 && trimmed.length <= BODY_MAX;
}

export function formatLocalRuleValue(
  value: LocalRuleValue | null,
  schema: LocalRuleValueSchema | null,
): string {
  if (!value) return "";
  if (typeof value.value === "boolean") return value.value ? "true" : "false";
  if (typeof value.value === "number") {
    return schema?.unit ? `${value.value}${schema.unit}` : String(value.value);
  }
  return value.value;
}

function snapshotField(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) return normalizeLocalRuleScope(value).join(",");
  if (typeof value === "object") {
    const parsed = parseLocalRuleValue(value);
    if (parsed) return String(parsed.value);
    return JSON.stringify(value);
  }
  if (typeof value === "boolean") return value ? "true" : "false";
  return String(value);
}

/** 이전·이후 스냅샷에서 바뀐 칸만. 비교 화면(FR-D05)용. */
export function diffLocalRuleSnapshots(
  before: LocalRuleSnapshot | null,
  after: LocalRuleSnapshot,
): LocalRuleDiff[] {
  const keys: (keyof LocalRuleSnapshot)[] = [
    "title",
    "body",
    "value",
    "scope",
    "related_article_id",
    "is_active",
    "template_id",
  ];
  const diffs: LocalRuleDiff[] = [];
  for (const field of keys) {
    const prev = snapshotField(before ? before[field] : null);
    const next = snapshotField(after[field]);
    if (prev !== next) diffs.push({ field, before: prev, after: next });
  }
  return diffs;
}

export function ackRate(acked: number, total: number): number {
  if (total <= 0) return 0;
  const safeAcked = Math.max(0, Math.min(acked, total));
  return Math.round((safeAcked / total) * 100);
}

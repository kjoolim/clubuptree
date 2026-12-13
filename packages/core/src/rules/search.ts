/**
 * 규칙 검색의 초성·동의어 (T-060, FR-D02, 08 TC-CORE-RS).
 * 전문검색·trigram(similarity > 0.2)은 RPC `search_rules`가 한다.
 * 여기 함수는 그 RPC와 같은 정규화·초성 판별을 순수 함수로 둔다.
 */

export type RuleSport = "golf" | "jokgu" | "badminton";

export type RuleSynonym = {
  term: string;
  canonical: string;
  /** null이면 모든 종목 */
  sport: RuleSport | null;
};

export type PreparedRuleQuery = {
  kind: "empty" | "chosung" | "text";
  /** 동의어·대소문자를 정리한 검색어. 초성이면 공백을 뺀 초성 */
  query: string;
  viaSynonym: boolean;
};

export type RuleHitSource = "local" | "official";

export type RuleSearchDoc = {
  id: string;
  source: RuleHitSource;
  sport: RuleSport;
  title: string;
  body: string;
  /** 비어 있으면 제목+본문으로 다시 만든다 */
  chosung: string;
  refCode: string | null;
  edition: string | null;
  overridesOfficial: boolean;
};

/** 한글 음절의 초성 19자. 호환 자모(U+3131~)와 맞춘다. */
const CHOSEONG = [
  "ㄱ",
  "ㄲ",
  "ㄴ",
  "ㄷ",
  "ㄸ",
  "ㄹ",
  "ㅁ",
  "ㅂ",
  "ㅃ",
  "ㅅ",
  "ㅆ",
  "ㅇ",
  "ㅈ",
  "ㅉ",
  "ㅊ",
  "ㅋ",
  "ㅌ",
  "ㅍ",
  "ㅎ",
] as const;

const CHOSEONG_SET = new Set<string>(CHOSEONG);

const HANGUL_BASE = 0xac00;
const HANGUL_LAST = 0xd7a3;
const HANGUL_CHO = 588;

/**
 * 시드 `rule_synonyms`와 같은 목록 (04 §13).
 * 라틴 표제어는 소문자로 둔다. SQL은 lower(term)으로 찾는다.
 */
export const DEFAULT_RULE_SYNONYMS: readonly RuleSynonym[] = [
  { term: "오비", canonical: "OB", sport: "golf" },
  { term: "ob", canonical: "OB", sport: "golf" },
  { term: "아웃오브바운드", canonical: "OB", sport: "golf" },
  { term: "아웃 오브 바운드", canonical: "OB", sport: "golf" },
  { term: "해저드", canonical: "페널티 구역", sport: "golf" },
  { term: "hazard", canonical: "페널티 구역", sport: "golf" },
  { term: "워터해저드", canonical: "페널티 구역", sport: "golf" },
  { term: "페널티구역", canonical: "페널티 구역", sport: "golf" },
  { term: "양파", canonical: "더블파", sport: "golf" },
  { term: "컨시드", canonical: "OK", sport: "golf" },
  { term: "concede", canonical: "OK", sport: "golf" },
  { term: "ok", canonical: "OK", sport: "golf" },
  { term: "멀리건", canonical: "멀리건", sport: "golf" },
  { term: "mulligan", canonical: "멀리건", sport: "golf" },
  { term: "언플레이어블", canonical: "언플레이어블", sport: "golf" },
  { term: "unplayable", canonical: "언플레이어블", sport: "golf" },
  { term: "분실구", canonical: "분실구", sport: "golf" },
  { term: "로스트볼", canonical: "분실구", sport: "golf" },
  { term: "lost ball", canonical: "분실구", sport: "golf" },
  { term: "잠정구", canonical: "잠정구", sport: "golf" },
  { term: "provisional", canonical: "잠정구", sport: "golf" },
  { term: "서비스", canonical: "서브", sport: "jokgu" },
  { term: "serve", canonical: "서브", sport: "jokgu" },
];

function lookupKey(term: string): string {
  return term.trim().replace(/\s+/g, " ").toLowerCase();
}

/** 음절은 초성으로, 이미 초성인 자모는 유지, 라틴·숫자는 소문자로. 나머지(공백·기호)는 뺀다. */
export function toChosung(text: string): string {
  let out = "";
  for (const ch of text) {
    const code = ch.codePointAt(0);
    if (code === undefined) continue;
    if (code >= HANGUL_BASE && code <= HANGUL_LAST) {
      const idx = Math.floor((code - HANGUL_BASE) / HANGUL_CHO);
      out += CHOSEONG[idx] ?? "";
    } else if (CHOSEONG_SET.has(ch)) {
      out += ch;
    } else if (/^[A-Za-z0-9]$/.test(ch)) {
      out += ch.toLowerCase();
    }
  }
  return out;
}

/** 공백을 뺀 뒤 초성 자모만 있으면 초성 질의다. */
export function isChosungQuery(text: string): boolean {
  const compact = text.replace(/\s+/g, "");
  if (compact.length === 0) return false;
  for (const ch of compact) {
    if (!CHOSEONG_SET.has(ch)) return false;
  }
  return true;
}

/**
 * 앞뒤 공백을 정리하고 동의어를 적용한다.
 * 동의어가 없고 라틴·숫자뿐이면 대문자로 올린다(" ob " → "OB").
 * 종목을 주면 그 종목 또는 종목 없는 동의어만 쓴다.
 */
export function normalizeRuleQuery(
  raw: string,
  synonyms: readonly RuleSynonym[],
  sport?: RuleSport | null,
): PreparedRuleQuery {
  const trimmed = raw.trim().replace(/\s+/g, " ");
  if (trimmed.length === 0) {
    return { kind: "empty", query: "", viaSynonym: false };
  }
  const key = lookupKey(trimmed);
  const matches = synonyms.filter((s) => {
    if (sport && s.sport && s.sport !== sport) return false;
    return lookupKey(s.term) === key;
  });
  matches.sort((a, b) => a.term.localeCompare(b.term));
  const hit = matches[0];
  let normalized = trimmed;
  if (hit) {
    normalized = hit.canonical;
  } else if (/^[A-Za-z0-9 ]+$/.test(trimmed)) {
    normalized = trimmed.toUpperCase();
  }
  if (isChosungQuery(normalized)) {
    return {
      kind: "chosung",
      query: normalized.replace(/\s+/g, ""),
      viaSynonym: Boolean(hit),
    };
  }
  return { kind: "text", query: normalized, viaSynonym: Boolean(hit) };
}

/**
 * 초성 질의가 동의어 표제어의 초성에 포함되면, 그 표제어의 정규 말을 함께 찾는다.
 * "ㅇㅂ" → 표제어 "오비" → "OB".
 */
export function expandChosungQuery(
  chosung: string,
  synonyms: readonly RuleSynonym[],
  sport?: RuleSport | null,
): string[] {
  if (!isChosungQuery(chosung)) return [];
  const needle = chosung.replace(/\s+/g, "");
  const found = new Set<string>();
  for (const s of synonyms) {
    if (sport && s.sport && s.sport !== sport) continue;
    if (!toChosung(s.term).includes(needle)) continue;
    if (s.canonical.length === 0) continue;
    if (s.canonical.replace(/\s+/g, "").toLowerCase() === needle) continue;
    found.add(s.canonical);
  }
  return [...found].sort((a, b) => a.localeCompare(b));
}

function docChosung(doc: RuleSearchDoc): string {
  if (doc.chosung.length > 0) return doc.chosung;
  return toChosung(`${doc.title} ${doc.body}`);
}

function includesText(doc: RuleSearchDoc, q: string): boolean {
  const hay = `${doc.title}\n${doc.body}`.toLowerCase();
  return hay.includes(q.toLowerCase());
}

/**
 * 메모리 안 문서 검색. 로컬 규칙이 공식 규칙보다 먼저다.
 * 종목을 주면 그 종목 문서만 남긴다.
 */
export function searchRuleDocs(
  docs: readonly RuleSearchDoc[],
  raw: string,
  synonyms: readonly RuleSynonym[],
  sport?: RuleSport | null,
): RuleSearchDoc[] {
  const prepared = normalizeRuleQuery(raw, synonyms, sport);
  if (prepared.kind === "empty") return [];
  const expansions =
    prepared.kind === "chosung" ? expandChosungQuery(prepared.query, synonyms, sport) : [];
  const hits = docs.filter((doc) => {
    if (sport && doc.sport !== sport) return false;
    if (prepared.kind === "chosung") {
      if (docChosung(doc).includes(prepared.query)) return true;
      return expansions.some((c) => includesText(doc, c));
    }
    return includesText(doc, prepared.query);
  });
  const q = prepared.query.toLowerCase();
  return [...hits].sort((a, b) => {
    const bySource = Number(a.source !== "local") - Number(b.source !== "local");
    if (bySource !== 0) return bySource;
    const byExact = Number(a.title.toLowerCase() !== q) - Number(b.title.toLowerCase() !== q);
    if (byExact !== 0) return byExact;
    return a.title.localeCompare(b.title);
  });
}

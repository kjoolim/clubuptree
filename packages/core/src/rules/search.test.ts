import { describe, expect, it } from "vitest";

import {
  DEFAULT_RULE_SYNONYMS,
  expandChosungQuery,
  isChosungQuery,
  normalizeRuleQuery,
  searchRuleDocs,
  toChosung,
} from "./search.js";
import type { RuleSearchDoc, RuleSynonym } from "./search.js";

const synonyms = DEFAULT_RULE_SYNONYMS;

function doc(partial: Partial<RuleSearchDoc> & Pick<RuleSearchDoc, "id" | "title">): RuleSearchDoc {
  return {
    source: "official",
    sport: "golf",
    body: "",
    chosung: "",
    refCode: null,
    edition: "2023",
    overridesOfficial: false,
    ...partial,
  };
}

describe("TC-CORE-RS 규칙 검색 초성·동의어 (08 §3.6)", () => {
  it('TC-CORE-RS-01: "오비"는 OB로 정규화된다', () => {
    const q = normalizeRuleQuery("오비", synonyms, "golf");
    expect(q).toEqual({ kind: "text", query: "OB", viaSynonym: true });
  });

  it('TC-CORE-RS-02: "ㅇㅂ"은 초성 질의를 판별하고 오비 항목과 맞는다', () => {
    expect(isChosungQuery("ㅇㅂ")).toBe(true);
    expect(toChosung("오비")).toBe("ㅇㅂ");
    const prepared = normalizeRuleQuery("ㅇㅂ", synonyms, "golf");
    expect(prepared.kind).toBe("chosung");
    expect(prepared.query).toBe("ㅇㅂ");
    const hits = searchRuleDocs(
      [doc({ id: "1", title: "오비", body: "선 밖으로 나간 공", chosung: "ㅇㅂ" })],
      "ㅇㅂ",
      synonyms,
      "golf",
    );
    expect(hits.map((h) => h.id)).toEqual(["1"]);
  });

  it('TC-CORE-RS-03: "해저드"는 페널티 구역이다', () => {
    expect(normalizeRuleQuery("해저드", synonyms, "golf").query).toBe("페널티 구역");
  });

  it('TC-CORE-RS-04: "양파"는 더블파다', () => {
    expect(normalizeRuleQuery("양파", synonyms, "golf")).toEqual({
      kind: "text",
      query: "더블파",
      viaSynonym: true,
    });
  });

  it('TC-CORE-RS-05: 공백·대소문자가 섞인 " ob "는 OB다', () => {
    expect(normalizeRuleQuery(" ob ", synonyms, "golf").query).toBe("OB");
    expect(normalizeRuleQuery(" Ob ", synonyms, "golf").query).toBe("OB");
  });
});

describe("초성 만들기", () => {
  it("음절·자모·라틴·숫자를 섞으면 초성만 남긴다", () => {
    expect(toChosung("")).toBe("");
    expect(toChosung("까")).toBe("ㄲ");
    expect(toChosung("ㅇ비")).toBe("ㅇㅂ");
    expect(toChosung("A오 1!")).toBe("aㅇ1");
    expect(toChosung("페널티 구역")).toBe("ㅍㄴㅌㄱㅇ");
  });

  it("초성이 아닌 질의는 걸러 낸다", () => {
    expect(isChosungQuery("")).toBe(false);
    expect(isChosungQuery("   ")).toBe(false);
    expect(isChosungQuery("오비")).toBe(false);
    expect(isChosungQuery("ㅇㅂa")).toBe(false);
    expect(isChosungQuery("ㄱㄴ")).toBe(true);
    expect(isChosungQuery("ㅇ ㅂ")).toBe(true);
  });
});

describe("동의어 정규화", () => {
  it("빈 문자열과 다른 종목 동의어는 그대로 둔다", () => {
    expect(normalizeRuleQuery("   ", synonyms, "golf").kind).toBe("empty");
    expect(normalizeRuleQuery("오비", synonyms, "jokgu")).toEqual({
      kind: "text",
      query: "오비",
      viaSynonym: false,
    });
    expect(normalizeRuleQuery("해저드", synonyms, null).query).toBe("페널티 구역");
  });

  it("동의어가 없는 라틴은 대문자로, 한글은 그대로 둔다", () => {
    expect(normalizeRuleQuery("driver", [], "golf")).toEqual({
      kind: "text",
      query: "DRIVER",
      viaSynonym: false,
    });
    expect(normalizeRuleQuery("드라이버", synonyms, "golf")).toEqual({
      kind: "text",
      query: "드라이버",
      viaSynonym: false,
    });
  });

  it("동의어 결과가 초성이면 초성 질의로 본다", () => {
    const custom: RuleSynonym[] = [{ term: "별명", canonical: "ㅇ ㅂ", sport: null }];
    expect(normalizeRuleQuery("별명", custom, "jokgu")).toEqual({
      kind: "chosung",
      query: "ㅇㅂ",
      viaSynonym: true,
    });
  });

  it("같은 표제어가 여러 개면 표제어 순으로 하나를 고른다", () => {
    const custom: RuleSynonym[] = [
      { term: "별", canonical: "둘째", sport: null },
      { term: " 별 ", canonical: "첫째", sport: null },
    ];
    expect(normalizeRuleQuery("별", custom, null).query).toBe("첫째");
  });

  it("초성 확장은 종목을 지키고, 같은 말은 빼며, 정규 말을 모은다", () => {
    expect(expandChosungQuery("ㅇㅂ", synonyms, "golf")).toContain("OB");
    expect(expandChosungQuery("ㅇㅂ", synonyms, "jokgu")).not.toContain("OB");
    expect(expandChosungQuery("드라이버", synonyms, "golf")).toEqual([]);
    expect(expandChosungQuery("", synonyms, "golf")).toEqual([]);
    const custom: RuleSynonym[] = [
      { term: "ㅇㅂ", canonical: "ㅇ ㅂ", sport: null },
      { term: "오비", canonical: "OB", sport: "golf" },
      { term: "오비빈", canonical: "", sport: null },
    ];
    expect(expandChosungQuery("ㅇㅂ", custom, "golf")).toEqual(["OB"]);
  });
});

describe("문서 검색 순서", () => {
  const docs: RuleSearchDoc[] = [
    doc({
      id: "off",
      source: "official",
      title: "경기 구역 밖으로 나간 공(OB)",
      body: "오비라고도 부른다",
      chosung: "ㄱㄱㄱㅇㅂㄲㄴㄱㄱㅇㅂ",
      refCode: "Rule 18.2",
    }),
    doc({
      id: "local-other",
      source: "local",
      title: "기타",
      body: "OB는 드롭",
      chosung: "ㄱㅌ",
      overridesOfficial: false,
    }),
    doc({
      id: "local-exact",
      source: "local",
      title: "OB",
      body: "우리 클럽",
      chosung: "ob",
      overridesOfficial: true,
    }),
    doc({
      id: "jokgu",
      source: "official",
      sport: "jokgu",
      title: "서브",
      body: "넣기",
      chosung: "ㅅㅂ",
    }),
  ];
  const jokguDoc = docs[3];
  if (!jokguDoc) throw new Error("족구 문서");

  it("빈 검색어는 결과가 없다", () => {
    expect(searchRuleDocs(docs, "  ", synonyms, "golf")).toEqual([]);
  });

  it("로컬이 먼저이고, 제목이 같은 로컬이 그다음 로컬보다 앞이다", () => {
    const hits = searchRuleDocs(docs, " ob ", synonyms, "golf");
    expect(hits.map((h) => h.id)).toEqual(["local-exact", "local-other", "off"]);
  });

  it("제목이 정확히 같지 않은 같은 출처는 제목 순이다", () => {
    const hits = searchRuleDocs(
      [
        doc({ id: "b", source: "local", title: "beta", body: "OB 안내", chosung: "ob" }),
        doc({ id: "a", source: "local", title: "alpha", body: "OB 처리", chosung: "ob" }),
      ],
      "ob",
      synonyms,
      "golf",
    );
    expect(hits.map((h) => h.id)).toEqual(["a", "b"]);
  });

  it("초성은 초성 칸이 비어 있어도 제목으로 맞추고, 다른 종목은 뺀다", () => {
    const hits = searchRuleDocs(
      [doc({ id: "bare", title: "오비", body: "", chosung: "" }), jokguDoc],
      "ㅇㅂ",
      synonyms,
      "golf",
    );
    expect(hits.map((h) => h.id)).toEqual(["bare"]);
  });

  it("초성으로 동의어의 정규 말도 찾는다", () => {
    const hits = searchRuleDocs(
      [doc({ id: "ob", title: "OB 처리", body: "선 밖", chosung: "ob" })],
      "ㅇㅂ",
      synonyms,
      "golf",
    );
    expect(hits.map((h) => h.id)).toEqual(["ob"]);
  });
});

import { describe, expect, it } from "vitest";

import {
  ackRate,
  defaultLocalRuleValue,
  diffLocalRuleSnapshots,
  formatLocalRuleValue,
  localRuleBodyOk,
  localRuleTitleOk,
  localRuleValueOk,
  normalizeLocalRuleScope,
  parseLocalRuleValue,
  parseLocalRuleValueSchema,
  isLocalRuleScope,
  type LocalRuleSnapshot,
} from "./localRule.js";

const intSchema = { type: "int" as const, min: 0, max: 3 };
const boolSchema = { type: "bool" as const };
const textSchema = { type: "text" as const };

const base: LocalRuleSnapshot = {
  title: "컨시드(OK) 거리",
  body: "퍼터 한 클럽",
  value: { value: 1 },
  scope: ["screen", "field"],
  related_article_id: null,
  is_active: true,
  template_id: "t1",
};

describe("로컬 규칙 값·범위 (T-062, FR-D03·D04)", () => {
  it("적용 범위는 all이면 나머지를 지우고, 빈 값은 전체다", () => {
    expect(normalizeLocalRuleScope(["field", "all", "screen"])).toEqual(["all"]);
    expect(normalizeLocalRuleScope(["tournament", "field", "field"])).toEqual([
      "field",
      "tournament",
    ]);
    expect(normalizeLocalRuleScope(["nope"])).toEqual(["all"]);
    expect(normalizeLocalRuleScope([])).toEqual(["all"]);
    expect(isLocalRuleScope("field")).toBe(true);
    expect(isLocalRuleScope("nope")).toBe(false);
  });

  it("멀리건 횟수는 0~3 정수만 받는다", () => {
    expect(localRuleValueOk(intSchema, { value: 1 })).toBe(true);
    expect(localRuleValueOk(intSchema, { value: 0 })).toBe(true);
    expect(localRuleValueOk(intSchema, { value: 3 })).toBe(true);
    expect(localRuleValueOk(intSchema, { value: 4 })).toBe(false);
    expect(localRuleValueOk(intSchema, { value: 1.5 })).toBe(false);
    expect(localRuleValueOk(intSchema, 2)).toBe(true);
    expect(parseLocalRuleValueSchema({ type: "int", min: 0, max: 3, unit: "m" })?.unit).toBe("m");
  });

  it("참/거짓·짧은 글 값 스키마를 검사한다", () => {
    expect(localRuleValueOk(boolSchema, { value: true })).toBe(true);
    expect(localRuleValueOk(boolSchema, { value: "yes" })).toBe(false);
    expect(localRuleValueOk(textSchema, { value: "서브는 시계" })).toBe(true);
    expect(localRuleValueOk(textSchema, { value: "" })).toBe(false);
    expect(defaultLocalRuleValue(intSchema)).toEqual({ value: 0 });
    expect(defaultLocalRuleValue(boolSchema)).toEqual({ value: false });
    expect(defaultLocalRuleValue(textSchema)).toEqual({ value: "" });
    expect(parseLocalRuleValue(null)).toBeNull();
    expect(parseLocalRuleValue([])).toBeNull();
    expect(parseLocalRuleValue({ other: 1 })).toBeNull();
    expect(parseLocalRuleValue({ value: { nested: 1 } })).toBeNull();
    expect(parseLocalRuleValueSchema({ type: "nope" })).toBeNull();
    expect(parseLocalRuleValueSchema(null)).toBeNull();
    expect(parseLocalRuleValueSchema([])).toBeNull();
    expect(
      parseLocalRuleValueSchema({ type: "int", min: Number.NaN, unit: "toolongunit" }),
    ).toEqual({ type: "int" });
    expect(localRuleValueOk({ type: "int" }, { value: 2 })).toBe(true);
    expect(localRuleValueOk(intSchema, { value: -1 })).toBe(false);
  });

  it("제목·본문 길이를 지킨다", () => {
    expect(localRuleTitleOk("컨시드(OK) 거리")).toBe(true);
    expect(localRuleTitleOk("")).toBe(false);
    expect(localRuleTitleOk("가".repeat(81))).toBe(false);
    expect(localRuleBodyOk("퍼터 한 클럽")).toBe(true);
    expect(localRuleBodyOk("")).toBe(false);
    expect(localRuleBodyOk("가".repeat(4001))).toBe(false);
  });

  it("값 표시는 단위를 붙인다", () => {
    expect(formatLocalRuleValue({ value: 2 }, { type: "int", unit: "m" })).toBe("2m");
    expect(formatLocalRuleValue({ value: 2 }, { type: "int" })).toBe("2");
    expect(formatLocalRuleValue({ value: true }, boolSchema)).toBe("true");
    expect(formatLocalRuleValue({ value: false }, boolSchema)).toBe("false");
    expect(formatLocalRuleValue({ value: "서브는 시계" }, textSchema)).toBe("서브는 시계");
    expect(formatLocalRuleValue(null, intSchema)).toBe("");
    expect(parseLocalRuleValue(2)).toEqual({ value: 2 });
    expect(parseLocalRuleValue(true)).toEqual({ value: true });
    expect(parseLocalRuleValue("한 클럽")).toEqual({ value: "한 클럽" });
  });
});

describe("로컬 규칙 이력 비교 (FR-D05)", () => {
  it("바뀐 칸만 남긴다", () => {
    const after: LocalRuleSnapshot = {
      ...base,
      body: "그린에서 한 클럽",
      scope: ["field"],
    };
    const diffs = diffLocalRuleSnapshots(base, after);
    expect(diffs.map((d) => d.field)).toEqual(["body", "scope"]);
    expect(diffs[0]).toEqual({
      field: "body",
      before: "퍼터 한 클럽",
      after: "그린에서 한 클럽",
    });
  });

  it("첫 버전이면 모든 칸이 추가다", () => {
    expect(diffLocalRuleSnapshots(null, base).some((d) => d.field === "title")).toBe(true);
  });

  it("값 객체를 파싱하지 못하면 JSON으로 비교한다", () => {
    const before = {
      ...base,
      value: { value: { nested: 1 } } as unknown as LocalRuleSnapshot["value"],
    };
    const diffs = diffLocalRuleSnapshots(before, base);
    expect(diffs.some((d) => d.field === "value" && d.before.includes("nested"))).toBe(true);
  });

  it("확인률은 0~100으로 반올림한다", () => {
    expect(ackRate(1, 4)).toBe(25);
    expect(ackRate(0, 0)).toBe(0);
    expect(ackRate(9, 8)).toBe(100);
  });
});

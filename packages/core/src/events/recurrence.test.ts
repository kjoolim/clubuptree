import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  addDaysToDate,
  addMonthsToDate,
  civilFromDays,
  continuousHorizon,
  daysFromCivil,
  daysInMonth,
  expandRecurrence,
  formatRRule,
  oneYearUntil,
  parseRRule,
  weekdayOfDays,
  yearEndUntil,
} from "./recurrence.js";

type Vector = {
  id: string;
  name: string;
  rrule: string;
  dtstart: string;
  untilDate?: string;
  maxCount?: number;
  horizonDate?: string;
  limit: number;
  expect?: string[];
  error?: boolean;
};

const vectors = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), "recurrence.vectors.json"), "utf8"),
) as { cases: Vector[] };

describe("TC-CORE-RR 반복 규칙 벡터 (pgTAP와 공용)", () => {
  for (const v of vectors.cases) {
    it(`${v.id} ${v.name}`, () => {
      const result = expandRecurrence(v);
      if (v.error) {
        expect(result).toEqual({ ok: false, error: "VALIDATION_FAILED" });
      } else {
        expect(result).toEqual({ ok: true, value: v.expect });
      }
    });
  }
});

describe("parseRRule · formatRRule", () => {
  it("지원 규칙을 정규 문자열로 되돌린다", () => {
    for (const [input, canonical] of [
      ["freq=weekly;byday=th,tu", "FREQ=WEEKLY;INTERVAL=1;BYDAY=TU,TH"],
      ["FREQ=WEEKLY;INTERVAL=2;BYDAY=SU,MO", "FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,SU"],
      ["FREQ=MONTHLY;BYDAY=-1SA", "FREQ=MONTHLY;BYDAY=-1SA"],
      ["FREQ=MONTHLY;INTERVAL=1;BYMONTHDAY=17", "FREQ=MONTHLY;BYMONTHDAY=17"],
    ] as const) {
      const parsed = parseRRule(input);
      expect(parsed.ok).toBe(true);
      if (parsed.ok) expect(formatRRule(parsed.value)).toBe(canonical);
    }
  });

  it("형식이 깨졌거나 지원 밖이면 오류 결과", () => {
    for (const bad of [
      "",
      "FREQ",
      "FREQ=WEEKLY;BYDAY=SA;BYDAY=SU",
      "FREQ=WEEKLY;BYDAY=SA=1",
      "FREQ=WEEKLY;BYDAY=SA,SA",
      "FREQ=WEEKLY;BYDAY=SA;UNTIL=20271231",
      "FREQ=MONTHLY;INTERVAL=2;BYMONTHDAY=1",
      "FREQ=MONTHLY",
      "FREQ=MONTHLY;BYMONTHDAY=0",
      "FREQ=MONTHLY;BYDAY=SU",
      "FREQ=MONTHLY;BYDAY=3SU;COUNT=2",
      "FREQ=YEARLY",
    ]) {
      expect(parseRRule(bad)).toEqual({ ok: false, error: "VALIDATION_FAILED" });
    }
  });
});

describe("expandRecurrence 입력 검사", () => {
  const base = { rrule: "FREQ=WEEKLY;BYDAY=SA", dtstart: "2027-01-02T08:00", limit: 3 };

  it("시작 형식·날짜·끝 값이 틀리면 오류", () => {
    for (const patch of [
      { dtstart: "2027-01-02 08:00" },
      { dtstart: "2027-02-30T08:00" },
      { dtstart: "2027-13-01T08:00" },
      { dtstart: "2027-01-02T24:00" },
      { dtstart: "2027-01-02T08:60" },
      { untilDate: "2027-1-2" },
      { horizonDate: "2027-02-29" },
      { maxCount: 0 },
      { maxCount: 201 },
      { maxCount: 1.5 },
    ]) {
      expect(expandRecurrence({ ...base, ...patch })).toEqual({
        ok: false,
        error: "VALIDATION_FAILED",
      });
    }
  });

  it("끝 날짜가 시작보다 앞이면 빈 목록", () => {
    expect(expandRecurrence({ ...base, untilDate: "2026-12-31" })).toEqual({ ok: true, value: [] });
  });

  it("limit 0이면 빈 목록, 끝이 없으면 limit까지(200 넘어도), limit이 무한이면 오류", () => {
    expect(expandRecurrence({ ...base, limit: 0 })).toEqual({ ok: true, value: [] });
    const all = expandRecurrence({ ...base, limit: 300 });
    expect(all.ok && all.value.length).toBe(300);
    expect(expandRecurrence({ ...base, limit: Number.POSITIVE_INFINITY })).toEqual({
      ok: false,
      error: "VALIDATION_FAILED",
    });
    const capped = expandRecurrence({ ...base, limit: Number.POSITIVE_INFINITY, maxCount: 2 });
    expect(capped.ok && capped.value.length).toBe(2);
  });

  it("매월은 100년치까지만 본다", () => {
    const r = expandRecurrence({
      rrule: "FREQ=MONTHLY;BYMONTHDAY=1",
      dtstart: "2027-01-01T10:00",
      limit: 5000,
    });
    expect(r.ok && r.value.length).toBe(1200);
  });

  it("매월 31일 계속은 범위 끝에서 멈춘다(없는 달이 끝이어도)", () => {
    const r = expandRecurrence({
      rrule: "FREQ=MONTHLY;BYMONTHDAY=31",
      dtstart: "2027-01-31T19:00",
      horizonDate: "2027-04-15",
      limit: 200,
    });
    expect(r).toEqual({ ok: true, value: ["2027-01-31T19:00", "2027-03-31T19:00"] });
    const until = expandRecurrence({
      rrule: "FREQ=MONTHLY;BYMONTHDAY=31",
      dtstart: "2027-01-31T19:00",
      untilDate: "2027-04-15",
      limit: 200,
    });
    expect(until).toEqual({ ok: true, value: ["2027-01-31T19:00", "2027-03-31T19:00"] });
  });

  it("매월 31일 200회는 끝까지 채운다", () => {
    const r = expandRecurrence({
      rrule: "FREQ=MONTHLY;BYMONTHDAY=31",
      dtstart: "2027-01-31T19:00",
      limit: 200,
    });
    expect(r.ok && r.value.length).toBe(200);
  });
});

describe("날짜 도우미", () => {
  it("civil ↔ days 왕복, 요일", () => {
    expect(daysFromCivil(1970, 1, 1)).toBe(0);
    expect(civilFromDays(daysFromCivil(2028, 2, 29))).toEqual({ y: 2028, m: 2, d: 29 });
    expect(civilFromDays(daysFromCivil(1969, 12, 31))).toEqual({ y: 1969, m: 12, d: 31 });
    expect(weekdayOfDays(daysFromCivil(2027, 1, 17))).toBe(0);
    expect(weekdayOfDays(-1)).toBe(3);
    expect(daysInMonth(2100, 2)).toBe(28);
    expect(daysInMonth(2000, 2)).toBe(29);
    expect(daysInMonth(2027, 12)).toBe(31);
  });

  it("달·날 더하기는 말일로 맞춘다", () => {
    expect(addMonthsToDate("2027-01-31", 1)).toBe("2027-02-28");
    expect(addMonthsToDate("2027-11-15", 3)).toBe("2028-02-15");
    expect(addMonthsToDate("bad", 1)).toBe("bad");
    expect(addDaysToDate("2027-12-31", 1)).toBe("2028-01-01");
    expect(addDaysToDate("bad", 1)).toBe("bad");
  });

  it("끝 기본값: 1년은 12번째 달 말일, 올해 12월, 계속은 12주·12개월", () => {
    expect(oneYearUntil("2027-01-17")).toBe("2027-12-31");
    expect(oneYearUntil("2026-12-11")).toBe("2027-11-30");
    expect(yearEndUntil("2027-03-01")).toBe("2027-12-31");
    const weekly = parseRRule("FREQ=WEEKLY;BYDAY=SA");
    const monthly = parseRRule("FREQ=MONTHLY;BYDAY=3SU");
    if (!weekly.ok || !monthly.ok) throw new Error("parse");
    expect(continuousHorizon(weekly.value, "2027-01-02")).toBe("2027-03-27");
    expect(continuousHorizon(monthly.value, "2027-01-17")).toBe("2028-01-01");
  });
});

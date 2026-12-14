import { describe, expect, it } from "vitest";

import {
  canSubmitCourses,
  courseEntryError,
  courseEntryErrors,
  defaultPar,
  holeCheck,
  initialCourseEntries,
} from "./courseEntry";

const lake = { name: "레이크", holes: 9, par: 36 };
const hill = { name: "힐", holes: 9, par: 36 };
const forest = { name: "포레스트", holes: 9, par: 36 };

describe("코스 정보 등록 검증 (FR-B29 ①)", () => {
  it("기본 파는 9홀 36, 18홀 72", () => {
    expect(defaultPar(9)).toBe(36);
    expect(defaultPar(18)).toBe(72);
  });

  it("이름은 앞뒤 공백을 빼고 1–20자", () => {
    expect(courseEntryError({ ...lake, name: "  " })).toBe("name");
    expect(courseEntryError({ ...lake, name: "가".repeat(21) })).toBe("name");
    expect(courseEntryError({ ...lake, name: ` ${"가".repeat(20)} ` })).toBeNull();
  });

  it("앞줄과 같은 이름(대소문자 무시)은 duplicate", () => {
    expect(courseEntryError({ ...lake, name: "Lake" }, [{ ...lake, name: "lake " }])).toBe(
      "duplicate",
    );
    expect(courseEntryErrors([lake, { ...hill, name: "레이크" }])).toEqual([null, "duplicate"]);
  });

  it("홀은 9·18만, 파는 9홀 27–45·18홀 54–80", () => {
    expect(courseEntryError({ ...lake, holes: 6 })).toBe("holes");
    expect(courseEntryError({ ...lake, par: 26 })).toBe("par");
    expect(courseEntryError({ ...lake, par: 45 })).toBeNull();
    expect(courseEntryError({ ...lake, par: 46 })).toBe("par");
    expect(courseEntryError({ ...lake, par: 35.5 })).toBe("par");
    expect(courseEntryError({ name: "전체", holes: 18, par: 53 })).toBe("par");
    expect(courseEntryError({ name: "전체", holes: 18, par: 80 })).toBeNull();
  });

  it("1–8줄이 모두 맞아야 보낼 수 있다", () => {
    expect(canSubmitCourses([])).toBe(false);
    expect(canSubmitCourses([lake, hill, forest])).toBe(true);
    expect(canSubmitCourses([lake, { ...hill, par: 99 }])).toBe(false);
    expect(
      canSubmitCourses(Array.from({ length: 9 }, (_, i) => ({ ...lake, name: `c${i}` }))),
    ).toBe(false);
  });
});

describe("홀 합계 경고 (FR-B29 ①: 막지 않고 경고만)", () => {
  it("공공데이터 홀 수와 같으면 match", () => {
    expect(holeCheck([lake, hill, forest], 27)).toEqual({ total: 27, status: "match" });
  });

  it("다르면 mismatch와 공공데이터 홀 수", () => {
    expect(holeCheck([lake, hill], 27)).toEqual({ total: 18, status: "mismatch", expected: 27 });
  });

  it("공공데이터 홀 수가 없으면 unknown, 잘못된 홀은 합에서 뺀다", () => {
    expect(holeCheck([lake, { ...hill, holes: 7 }], null)).toEqual({ total: 9, status: "unknown" });
    expect(holeCheck([lake], 0)).toEqual({ total: 9, status: "unknown" });
  });
});

describe("처음 보여 줄 줄", () => {
  it("27홀이면 9홀 세 줄, 18홀이면 18홀 한 줄, 모르면 9홀 두 줄", () => {
    expect(initialCourseEntries(27)).toHaveLength(3);
    expect(initialCourseEntries(27)[0]).toEqual({ name: "", holes: 9, par: 36 });
    expect(initialCourseEntries(18)).toEqual([{ name: "", holes: 18, par: 72 }]);
    expect(initialCourseEntries(null)).toHaveLength(2);
    expect(initialCourseEntries(20)).toHaveLength(2);
    expect(initialCourseEntries(90)).toHaveLength(8);
  });
});

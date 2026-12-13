import { describe, expect, it } from "vitest";

import {
  canPickBack,
  combineCourses,
  defaultCoursePick,
  pickBack,
  pickFront,
  type VenueCourse,
} from "./venueCourses.js";

const lake: VenueCourse = { id: "l", name: "레이크", holes: 9, par: 36 };
const valley: VenueCourse = { id: "v", name: "밸리", holes: 9, par: 36 };
const mountain: VenueCourse = { id: "m", name: "마운틴", holes: 9, par: 35 };
const full: VenueCourse = { id: "f", name: "전체 18홀", holes: 18, par: 72 };
const east: VenueCourse = { id: "e", name: "동코스", holes: 18, par: 72 };

describe("defaultCoursePick", () => {
  it("코스가 없으면 아무것도 고르지 않는다", () => {
    expect(defaultCoursePick([])).toEqual({ front: null, back: null });
  });
  it("18홀 코스면 그 하나만 고른다", () => {
    expect(defaultCoursePick([full])).toEqual({ front: full, back: null });
  });
  it("9홀 코스가 둘이면 앞의 두 개를 전반·후반으로", () => {
    expect(defaultCoursePick([lake, valley])).toEqual({ front: lake, back: valley });
  });
  it("9홀 코스가 3개 이상(27홀)이면 비워 두고 직접 고르게 한다", () => {
    expect(defaultCoursePick([lake, valley, mountain])).toEqual({ front: null, back: null });
  });
  it("9홀 코스가 하나면 전반만", () => {
    expect(defaultCoursePick([lake])).toEqual({ front: lake, back: null });
  });
});

describe("전반·후반 고르기", () => {
  it("전반이 18홀이면 후반을 고를 수 없다", () => {
    expect(canPickBack(full)).toBe(false);
    expect(canPickBack(null)).toBe(false);
    expect(pickBack({ front: full, back: null }, lake)).toEqual({ front: full, back: null });
  });
  it("후반 칩을 다시 누르면 비운다", () => {
    const pick = pickBack({ front: lake, back: null }, valley);
    expect(pick.back).toBe(valley);
    expect(pickBack(pick, valley).back).toBeNull();
  });
  it("18홀 코스는 후반으로 고를 수 없다", () => {
    expect(pickBack({ front: lake, back: null }, full).back).toBeNull();
  });
  it("전반을 18홀로 바꾸면 후반을 비우고, 9홀로 바꾸면 후반을 둔다", () => {
    expect(pickFront({ front: lake, back: valley }, full)).toEqual({ front: full, back: null });
    expect(pickFront({ front: lake, back: valley }, mountain)).toEqual({
      front: mountain,
      back: valley,
    });
  });
});

describe("combineCourses", () => {
  it("TC-GV-07 레이크/밸리 → '…· 레이크/밸리', 18홀 파 72", () => {
    expect(combineCourses("솔빛레이크CC", { front: lake, back: valley }, 3)).toEqual({
      label: "솔빛레이크CC · 레이크/밸리",
      holes: 18,
      par: 72,
    });
  });
  it("9홀만 돌면 9홀, 파는 그 코스 파", () => {
    expect(combineCourses("솔빛레이크CC", { front: mountain, back: null }, 3)).toEqual({
      label: "솔빛레이크CC · 마운틴",
      holes: 9,
      par: 35,
    });
  });
  it("코스가 하나뿐인 골프장은 골프장 이름만", () => {
    expect(combineCourses("하늘레이크CC", { front: full, back: null }, 1)?.label).toBe(
      "하늘레이크CC",
    );
  });
  it("18홀 코스가 여럿이면 코스 이름을 붙인다", () => {
    expect(combineCourses("넓은CC", { front: east, back: null }, 2)?.label).toBe("넓은CC · 동코스");
  });
  it("코스를 안 골랐거나 합이 9·18홀이 아니면 null", () => {
    expect(combineCourses("솔빛", { front: null, back: null }, 0)).toBeNull();
    expect(combineCourses("솔빛", { front: full, back: east }, 2)).toBeNull();
  });
  it("이름은 80자까지", () => {
    const long = "가".repeat(78);
    expect(combineCourses(long, { front: lake, back: valley }, 3)?.label).toHaveLength(80);
  });
});

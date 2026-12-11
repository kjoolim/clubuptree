import {
  highlightParts,
  kakaoMapUrl,
  makePick,
  pickLabel,
  shortSigungu,
  venueRegion,
} from "../venueView";
import { NURI, SOL } from "./fixtures";

describe("골프장 표시 (SCR-438a)", () => {
  it("지역은 '경기 양주'처럼 시·군·구를 뗀다", () => {
    expect(venueRegion(SOL)).toBe("경기 양주");
    expect(shortSigungu("용인시 처인구")).toBe("용인");
    expect(shortSigungu("중구")).toBe("중구");
    expect(venueRegion({ sido: "세종", sigungu: null })).toBe("세종");
    expect(venueRegion({ sido: null, sigungu: null })).toBeNull();
  });

  it("이름 속 검색어를 나눈다(대소문자 무시)", () => {
    expect(highlightParts("솔빛레이크CC", "레이크")).toEqual([
      { text: "솔빛", hit: false },
      { text: "레이크", hit: true },
      { text: "CC", hit: false },
    ]);
    expect(highlightParts("솔빛레이크CC", "cc")).toEqual([
      { text: "솔빛레이크", hit: false },
      { text: "CC", hit: true },
    ]);
    expect(highlightParts("솔빛레이크CC", "")).toEqual([{ text: "솔빛레이크CC", hit: false }]);
    expect(highlightParts("솔빛레이크CC", "하늘")).toEqual([{ text: "솔빛레이크CC", hit: false }]);
  });

  it("고른 값의 이름: 코스가 있으면 코스까지, 없으면 골프장 이름", () => {
    const lake = SOL.courses[0]!;
    const valley = SOL.courses[1]!;
    expect(pickLabel(makePick(SOL, { front: lake, back: valley }))).toBe(
      "솔빛레이크CC · 레이크/밸리",
    );
    expect(pickLabel(makePick(NURI, { front: null, back: null }))).toBe("누리레이크GC");
  });

  it("지도 링크는 이름으로 카카오 지도를 연다(검색 결과를 저장하지 않음)", () => {
    expect(kakaoMapUrl("솔빛레이크CC")).toBe(
      `https://map.kakao.com/?q=${encodeURIComponent("솔빛레이크CC")}`,
    );
  });
});

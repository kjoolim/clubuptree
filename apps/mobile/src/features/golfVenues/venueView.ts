// SCR-438a 결과 줄 표시: '경기 양주 · 27홀 · 대중제', 이름 속 검색어 강조, 카카오 지도 링크

import { combineCourses, type CourseCombo, type CoursePick } from "@clubuptree/core";

import type { GolfVenue } from "./api";

/** 고른 골프장·코스. combo가 null이면 코스 정보 없이 골프장만 고른 것 */
export type GolfVenuePick = {
  venue: GolfVenue;
  front: CoursePick["front"];
  back: CoursePick["back"];
  combo: CourseCombo | null;
};

export function makePick(venue: GolfVenue, pick: CoursePick): GolfVenuePick {
  return {
    venue,
    front: pick.front,
    back: pick.back,
    combo: combineCourses(venue.name, pick, venue.courses.length),
  };
}

/** 라운드·일정에 남길 이름 (코스를 안 골랐으면 골프장 이름) */
export function pickLabel(pick: GolfVenuePick): string {
  return pick.combo?.label ?? pick.venue.name;
}

/** '양주시' → '양주', '용인시 처인구' → '용인' */
export function shortSigungu(sigungu: string | null): string | null {
  if (!sigungu) return null;
  const first = sigungu.split(" ")[0] ?? sigungu;
  return first.length > 2 ? first.replace(/(시|군|구)$/, "") : first;
}

export function venueRegion(venue: Pick<GolfVenue, "sido" | "sigungu">): string | null {
  const parts = [venue.sido, shortSigungu(venue.sigungu)].filter(Boolean);
  return parts.length ? parts.join(" ") : null;
}

/** 이름에서 검색어와 같은 부분(대소문자 무시)을 나눈다. 못 찾으면 한 덩어리 */
export function highlightParts(name: string, q: string): { text: string; hit: boolean }[] {
  const needle = q.trim().toLowerCase();
  const at = needle ? name.toLowerCase().indexOf(needle) : -1;
  if (at < 0) return [{ text: name, hit: false }];
  return [
    { text: name.slice(0, at), hit: false },
    { text: name.slice(at, at + needle.length), hit: true },
    { text: name.slice(at + needle.length), hit: false },
  ].filter((p) => p.text.length > 0);
}

/** 지도 링크: 검색 결과를 저장하지 않고 이름으로 카카오 지도를 연다 (FR-B28 ⑦) */
export function kakaoMapUrl(name: string): string {
  return `https://map.kakao.com/?q=${encodeURIComponent(name)}`;
}

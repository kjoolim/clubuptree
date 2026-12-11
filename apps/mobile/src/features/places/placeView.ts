// SCR-438 장소 줄 설명 (목업 Places: "지도 링크 있음 · 코스 OUT/IN", "연습 모임")

import type { Place } from "./api";

type Translate = (key: string, opts?: Record<string, unknown>) => string;

export function placeSubtitle(place: Place, t: Translate): string {
  const parts: string[] = [];
  if (place.map_url) parts.push(t("places.hasMap"));
  if (place.course_labels?.length === 2) {
    parts.push(t("places.courses", { list: place.course_labels.join("/") }));
  }
  if (place.note) parts.push(place.note);
  return parts.join(" · ");
}

export function activePlaces(places: Place[]): Place[] {
  return places.filter((p) => !p.archived_at);
}

export function defaultPlace(places: Place[]): Place | null {
  return places.find((p) => p.is_default && !p.archived_at) ?? null;
}

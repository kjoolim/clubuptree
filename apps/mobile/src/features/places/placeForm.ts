// SCR-438 장소 입력 → upsert_place 입력. 서버(0060 upsert_place)와 같은 규칙으로 먼저 검사한다.

import type { Place, PlaceInput } from "./api";

export type PlaceForm = {
  name: string;
  mapUrl: string;
  note: string;
  courses: [string, string];
  /** 연결한 골프장 (FR-B28 ④) */
  venue: { id: string; name: string } | null;
};
export type PlaceFormError = "name" | "mapUrl" | "courses";

export const emptyPlaceForm: PlaceForm = {
  name: "",
  mapUrl: "",
  note: "",
  courses: ["", ""],
  venue: null,
};

export function placeFormFrom(place: Place): PlaceForm {
  const [a = "", b = ""] = place.course_labels ?? [];
  return {
    name: place.name,
    mapUrl: place.map_url ?? "",
    note: place.note ?? "",
    courses: [a, b],
    venue: place.golf_venue_id
      ? { id: place.golf_venue_id, name: place.golf_venue?.name ?? place.name }
      : null,
  };
}

/**
 * 골프장을 연결하면 코스 이름을 그 골프장 코스로 채운다(사용자 수정 가능). 이름·지도 링크는 비어 있을 때만 채운다.
 * 전반·후반을 골랐으면 그 둘, 아니면 앞의 두 코스. 코스가 하나뿐이면 지금 값을 둔다.
 */
export function withVenue(
  form: PlaceForm,
  venue: { id: string; name: string; mapUrl: string },
  courseNames: { picked: string[]; all: string[] },
): PlaceForm {
  const names = courseNames.picked.length === 2 ? courseNames.picked : courseNames.all.slice(0, 2);
  return {
    ...form,
    venue: { id: venue.id, name: venue.name },
    name: form.name.trim() ? form.name : venue.name,
    mapUrl: form.mapUrl.trim() ? form.mapUrl : venue.mapUrl,
    courses: names.length === 2 ? [names[0]!, names[1]!] : form.courses,
  };
}

export function buildPlaceInput(
  form: PlaceForm,
  opts: { clubId: string; id?: string; golf: boolean },
): { ok: true; input: PlaceInput } | { ok: false; error: PlaceFormError } {
  const name = form.name.trim();
  if (name.length < 1 || name.length > 60) return { ok: false, error: "name" };
  const mapUrl = form.mapUrl.trim();
  if (mapUrl && !/^https?:\/\/\S+$/i.test(mapUrl)) return { ok: false, error: "mapUrl" };
  const [c1, c2] = form.courses.map((c) => c.trim());
  let courses: [string, string] | null = null;
  if (opts.golf && (c1 || c2)) {
    if (!c1 || !c2) return { ok: false, error: "courses" };
    courses = [c1, c2];
  }
  return {
    ok: true,
    input: {
      ...(opts.id ? { id: opts.id } : {}),
      club_id: opts.clubId,
      name,
      map_url: mapUrl || null,
      note: form.note.trim() || null,
      course_labels: courses,
      golf_venue_id: opts.golf ? (form.venue?.id ?? null) : null,
    },
  };
}

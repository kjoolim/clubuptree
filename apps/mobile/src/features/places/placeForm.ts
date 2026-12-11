// SCR-438 장소 입력 → upsert_place 입력. 서버(0060 upsert_place)와 같은 규칙으로 먼저 검사한다.

import type { Place, PlaceInput } from "./api";

export type PlaceForm = { name: string; mapUrl: string; note: string; courses: [string, string] };
export type PlaceFormError = "name" | "mapUrl" | "courses";

export const emptyPlaceForm: PlaceForm = { name: "", mapUrl: "", note: "", courses: ["", ""] };

export function placeFormFrom(place: Place): PlaceForm {
  const [a = "", b = ""] = place.course_labels ?? [];
  return { name: place.name, mapUrl: place.map_url ?? "", note: place.note ?? "", courses: [a, b] };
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
    },
  };
}

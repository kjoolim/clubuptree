import { z } from "zod";

import { getSupabase } from "../../lib/supabase/client";

// 자주 쓰는 장소·기본 장소 (FR-A30, SCR-438·403, 05_API upsert_place·archive_place·set_default_place)

const placeSchema = z.object({
  id: z.string().uuid(),
  club_id: z.string().uuid(),
  name: z.string(),
  map_url: z.string().nullable(),
  note: z.string().nullable(),
  course_labels: z.array(z.string()).nullable(),
  golf_venue_id: z.string().uuid().nullable().default(null),
  golf_venue: z.object({ name: z.string() }).nullable().optional(),
  is_default: z.boolean(),
  sort: z.number(),
  archived_at: z.string().nullable(),
});

export type Place = z.infer<typeof placeSchema>;

/** 보관한 장소도 함께 (지난 일정·보관 목록용). 기본 장소 → 순서대로 */
export async function listPlaces(clubId: string): Promise<Place[]> {
  const { data, error } = await getSupabase()
    .from("club_places")
    .select(
      "id,club_id,name,map_url,note,course_labels,golf_venue_id,golf_venue:golf_venues(name),is_default,sort,archived_at",
    )
    .eq("club_id", clubId)
    .order("is_default", { ascending: false })
    .order("sort", { ascending: true });
  if (error) throw error;
  return z.array(placeSchema).parse(data ?? []);
}

const placeInput = z.object({
  id: z.string().uuid().optional(),
  club_id: z.string().uuid(),
  name: z.string().trim().min(1).max(60),
  map_url: z
    .string()
    .trim()
    .regex(/^https?:\/\/\S+$/i)
    .nullable(),
  note: z.string().trim().max(200).nullable(),
  course_labels: z
    .tuple([z.string().trim().min(1).max(20), z.string().trim().min(1).max(20)])
    .nullable(),
  golf_venue_id: z.string().uuid().nullable().default(null),
});

export type PlaceInput = z.input<typeof placeInput>;

export async function upsertPlace(input: PlaceInput, applyToFuture = false): Promise<string> {
  const { data, error } = await getSupabase().rpc("upsert_place", {
    p_place: placeInput.parse(input),
    p_apply_to_future: applyToFuture,
  });
  if (error) throw error;
  return z.string().uuid().parse(data);
}

export async function setDefaultPlace(placeId: string, applyToFuture = false): Promise<void> {
  const { error } = await getSupabase().rpc("set_default_place", {
    p_place_id: placeId,
    p_apply_to_future: applyToFuture,
  });
  if (error) throw error;
}

export async function archivePlace(placeId: string): Promise<void> {
  const { error } = await getSupabase().rpc("archive_place", { p_place_id: placeId });
  if (error) throw error;
}

/** 이 장소를 쓰는 앞으로의 일정 중 따로 장소를 바꾸지 않은 일정 수 (서버 _apply_place_to_future와 같은 조건) */
export async function countFuturePlaceEvents(
  clubId: string,
  placeId: string,
  now: Date,
): Promise<number> {
  const { count, error } = await getSupabase()
    .from("events")
    .select("id", { count: "exact", head: true })
    .eq("club_id", clubId)
    .eq("place_id", placeId)
    .gt("starts_at", now.toISOString())
    .not("overridden", "cs", "{place}");
  if (error) throw error;
  return count ?? 0;
}

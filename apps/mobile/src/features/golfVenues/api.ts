import { z } from "zod";

import { getSupabase } from "../../lib/supabase/client";

// 골프장 고르기 (FR-B28, SCR-438a, 05_API §2.0a search_golf_venues)

const courseSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  holes: z.number().int(),
  par: z.number().int(),
  verified: z.boolean().optional(),
});

const venueSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  kind: z.enum(["field", "screen"]),
  sido: z.string().nullable(),
  sigungu: z.string().nullable(),
  holes_total: z.number().int().nullable(),
  ownership: z.string().nullable(),
  verified: z.boolean(),
  map_url: z.string().nullable(),
  courses: z.array(courseSchema),
  club_used: z.boolean(),
});

export type GolfVenueCourse = z.infer<typeof courseSchema>;
export type GolfVenue = z.infer<typeof venueSchema>;
export type GolfVenueKind = GolfVenue["kind"];

export type SearchGolfVenuesInput = {
  q: string;
  kind: GolfVenueKind | null;
  clubId: string | null;
  mineOnly: boolean;
  limit?: number;
};

export async function searchGolfVenues(input: SearchGolfVenuesInput): Promise<GolfVenue[]> {
  const { data, error } = await getSupabase().rpc("search_golf_venues", {
    p_q: input.q.trim(),
    p_kind: input.kind,
    p_club_id: input.clubId,
    p_mine_only: input.mineOnly,
    p_limit: input.limit ?? 20,
  });
  if (error) throw error;
  return z.array(venueSchema).parse(data ?? []);
}

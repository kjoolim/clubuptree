import { z } from "zod";

import { getSupabase } from "../../lib/supabase/client";

// 골프장 고르기 (FR-B28, SCR-438a, 05_API §2.0a search_golf_venues)

const courseSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  holes: z.number().int(),
  par: z.number().int(),
  verified: z.boolean().optional(),
  hole_pars: z.array(z.number().int()).nullable().optional(),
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

// 코스 등록·골프장 직접 추가·수정 제안 (FR-B29, SCR-438b, 05_API §2.0a, 0070)

export type GolfContribError =
  "forbidden" | "rateLimited" | "hasCourses" | "duplicate" | "invalid" | "failed";

export class GolfContribFailed extends Error {
  constructor(
    readonly kind: GolfContribError,
    /** duplicate일 때 이미 있는 골프장 id */
    readonly existingId: string | null = null,
  ) {
    super(kind);
  }
}

function contribError(error: { message?: string; details?: string | null }): GolfContribFailed {
  const msg = error.message ?? "";
  if (msg.includes("RATE_LIMITED")) return new GolfContribFailed("rateLimited");
  if (msg.includes("FORBIDDEN")) return new GolfContribFailed("forbidden");
  if (msg.includes("DUPLICATE")) {
    const id = z.string().uuid().safeParse(error.details);
    return new GolfContribFailed("duplicate", id.success ? id.data : null);
  }
  if (msg.includes("VALIDATION_FAILED")) {
    return new GolfContribFailed(error.details === "has_courses" ? "hasCourses" : "invalid");
  }
  return new GolfContribFailed("failed");
}

export type NewCourse = {
  name: string;
  holes: number;
  par: number;
  hole_pars?: number[] | null;
};

/** 코스가 없는 골프장에 코스 등록 (운영진). 넣은 순서대로 새 코스를 돌려준다 */
export async function addGolfCourses(
  venueId: string,
  courses: NewCourse[],
): Promise<GolfVenueCourse[]> {
  const clean = courses.map((c) => ({
    name: c.name.trim(),
    holes: c.holes,
    par: c.par,
    ...(c.hole_pars && c.hole_pars.length ? { hole_pars: c.hole_pars } : {}),
  }));
  const { data, error } = await getSupabase().rpc("add_golf_courses", {
    p_venue_id: venueId,
    p_courses: clean,
  });
  if (error) throw contribError(error);
  const ids = z.array(z.string().uuid()).length(clean.length).parse(data);
  return clean.map((c, i) => ({
    id: ids[i]!,
    name: c.name,
    holes: c.holes,
    par: c.par,
    hole_pars: c.hole_pars ?? null,
    verified: false,
  }));
}

export type NewVenue = {
  name: string;
  kind: GolfVenueKind;
  sido: string;
  sigungu: string;
  holesTotal: number | null;
};

/** 목록에 없는 골프장 직접 추가 (운영진). 확인 전 상태로 바로 쓸 수 있다 */
export async function addGolfVenue(input: NewVenue): Promise<GolfVenue> {
  const venue = {
    name: input.name.trim(),
    kind: input.kind,
    sido: input.sido.trim(),
    sigungu: input.sigungu.trim() || null,
    holes_total: input.kind === "field" ? input.holesTotal : null,
  };
  const { data, error } = await getSupabase().rpc("add_golf_venue", { p_venue: venue });
  if (error) throw contribError(error);
  return {
    id: z.string().uuid().parse(data),
    name: venue.name,
    kind: venue.kind,
    sido: venue.sido,
    sigungu: venue.sigungu,
    holes_total: venue.holes_total,
    ownership: null,
    verified: false,
    map_url: null,
    courses: [],
    club_used: false,
  };
}

export type SuggestionKind = "add_course" | "rename" | "par" | "archive" | "close_venue";

export type SuggestionInput =
  | { kind: "add_course"; name: string; holes: number; par: number; note?: string }
  | { kind: "rename"; courseId: string; name: string; note?: string }
  | { kind: "par"; courseId: string; par: number; note?: string }
  | { kind: "archive"; courseId: string; note?: string }
  | { kind: "close_venue"; note?: string };

function suggestionPayload(s: SuggestionInput): Record<string, unknown> {
  const note = s.note?.trim() ? { note: s.note.trim() } : {};
  switch (s.kind) {
    case "add_course":
      return { name: s.name.trim(), holes: s.holes, par: s.par, ...note };
    case "rename":
      return { course_id: s.courseId, name: s.name.trim(), ...note };
    case "par":
      return { course_id: s.courseId, par: s.par, ...note };
    case "archive":
      return { course_id: s.courseId, ...note };
    case "close_venue":
      return note;
  }
}

/** 수정 제안 (회원). 운영팀이 확인하면 반영된다 */
export async function suggestGolfCourseChange(
  venueId: string,
  input: SuggestionInput,
): Promise<string> {
  const { data, error } = await getSupabase().rpc("suggest_golf_course_change", {
    p_venue_id: venueId,
    p_kind: input.kind,
    p_payload: suggestionPayload(input),
  });
  if (error) throw contribError(error);
  return z.string().uuid().parse(data);
}

const suggestionSchema = z.object({
  id: z.string().uuid(),
  kind: z.enum([
    "add_course",
    "rename",
    "par",
    "hole_pars",
    "archive",
    "venue_info",
    "close_venue",
  ]),
  status: z.enum(["pending", "approved", "rejected"]),
  created_at: z.string(),
});

export type GolfSuggestion = z.infer<typeof suggestionSchema>;

/** 내가 이 골프장에 보낸 제안 (RLS: 본인 것만) */
export async function listMyGolfSuggestions(venueId: string): Promise<GolfSuggestion[]> {
  const { data, error } = await getSupabase()
    .from("golf_course_suggestions")
    .select("id,kind,status,created_at")
    .eq("venue_id", venueId)
    .order("created_at", { ascending: false })
    .limit(20);
  if (error) throw error;
  return z.array(suggestionSchema).parse(data ?? []);
}

const venueRowSchema = venueSchema.omit({ courses: true, club_used: true }).extend({
  status: z.enum(["open", "closed"]),
  golf_venue_courses: z.array(
    courseSchema.extend({ status: z.enum(["active", "archived"]), sort: z.number().int() }),
  ),
});

/** /golf/venues/[id]/courses 진입용 골프장 한 곳 (운영 중인 코스만) */
export async function getGolfVenue(id: string): Promise<GolfVenue | null> {
  const { data, error } = await getSupabase()
    .from("golf_venues")
    .select(
      "id,name,kind,sido,sigungu,holes_total,ownership,verified,map_url,status,golf_venue_courses(id,name,holes,par,hole_pars,verified,status,sort)",
    )
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const row = venueRowSchema.parse(data);
  const { golf_venue_courses: courses, status: _status, ...venue } = row;
  return {
    ...venue,
    club_used: false,
    courses: courses
      .filter((c) => c.status === "active")
      .sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name))
      .map(({ status: _s, sort: _o, ...c }) => c),
  };
}

const courseMetaSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  holes: z.number().int(),
  par: z.number().int(),
  hole_pars: z.array(z.number().int()).nullable().optional(),
  venue_id: z.string().uuid(),
  golf_venues: z
    .object({
      id: z.string().uuid(),
      name: z.string(),
      kind: z.enum(["field", "screen"]),
    })
    .nullable()
    .optional(),
});

export type GolfCourseMeta = {
  id: string;
  name: string;
  holes: 9 | 18;
  par: number;
  holePars: number[] | null;
  venueId: string;
  venueName: string;
  venueKind: GolfVenueKind;
};

/** 코스 홀 화면용 코스·골프장 메타 (CLU-203) */
export async function getGolfCourseMeta(courseId: string): Promise<GolfCourseMeta | null> {
  const { data, error } = await getSupabase()
    .from("golf_venue_courses")
    .select("id,name,holes,par,hole_pars,venue_id,golf_venues(id,name,kind)")
    .eq("id", courseId)
    .eq("status", "active")
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const row = courseMetaSchema.parse(data);
  const holes = row.holes === 18 ? 18 : 9;
  return {
    id: row.id,
    name: row.name,
    holes,
    par: row.par,
    holePars: row.hole_pars ?? null,
    venueId: row.venue_id,
    venueName: row.golf_venues?.name ?? "",
    venueKind: row.golf_venues?.kind ?? "field",
  };
}

const courseHolesRpcSchema = z.object({
  course_id: z.string().uuid(),
  holes: z.number().int(),
  par: z.number().int(),
  hole_pars: z.array(z.number().int()).nullable(),
  hole_handicaps: z.array(z.number().int()).nullable().optional(),
  source: z.string(),
  verified: z.boolean(),
  hole_source: z.string().nullable().optional(),
  hole_confidence: z.string().nullable().optional(),
});

export type CourseHolesDetail = z.infer<typeof courseHolesRpcSchema>;

/** get_course_holes — 클럽 override 반영 (CLU-177/203) */
export async function getCourseHolesDetail(
  courseId: string,
  clubId?: string | null,
): Promise<CourseHolesDetail | null> {
  const { data, error } = await getSupabase().rpc("get_course_holes", {
    p_course_id: courseId,
    p_club_id: clubId ?? null,
  });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return null;
  const parsed = courseHolesRpcSchema.safeParse(row);
  return parsed.success ? parsed.data : null;
}

/** 클럽 홀 파 덮어쓰기 → 마스터와 다르면 hole_pars 제안 (0105/0106) */
export async function upsertClubCourseOverride(input: {
  clubId: string;
  courseId: string;
  holePars: number[];
  holeHandicaps?: number[] | null;
  par?: number | null;
}): Promise<string> {
  const { data, error } = await getSupabase().rpc("upsert_club_course_override", {
    p_club_id: input.clubId,
    p_course_id: input.courseId,
    p_hole_pars: input.holePars,
    p_hole_handicaps: input.holeHandicaps ?? null,
    p_par: input.par ?? null,
  });
  if (error) throw contribError(error);
  return z.string().uuid().parse(data);
}

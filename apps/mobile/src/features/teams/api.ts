import { z } from "zod";

import { getSupabase } from "../../lib/supabase/client";

const saveResultSchema = z.object({
  sheet_id: z.string().uuid(),
  version: z.number().int(),
});

const balanceResultSchema = z.object({
  seed: z.number(),
  teams: z.array(
    z.object({
      team_no: z.number().int(),
      player_ids: z.array(z.string().uuid()),
      avg_rating: z.number(),
    }),
  ),
  spread: z.number(),
  repeat_pairs: z.number(),
  constraint_violations: z.number(),
});

const groupsBalanceResultSchema = z.object({
  seed: z.number(),
  groups: z.array(
    z.object({
      group_no: z.number().int(),
      player_ids: z.array(z.string().uuid()),
      avg_handicap: z.number(),
      captain_id: z.string().uuid().nullable(),
      gender: z
        .object({
          male: z.number().int(),
          female: z.number().int(),
          unknown: z.number().int(),
        })
        .nullable()
        .optional(),
    }),
  ),
  spread: z.number(),
  repeat_pairs: z.number(),
  constraint_violations: z.number(),
  unknown_gender_count: z.number().int().optional(),
  gender_mix_mode: z.enum(["same", "mixed"]).nullable().optional(),
});

const savedConstraintSchema = z.object({
  id: z.string().uuid(),
  label: z.string(),
  constraint_def: z.record(z.string(), z.unknown()),
});

export type TeamSlotInput = {
  user_id: string;
  team_no: number;
  is_captain?: boolean;
};

export async function canMakeTeams(eventId: string): Promise<boolean> {
  const { data, error } = await getSupabase().rpc("can_make_teams", { p_event: eventId });
  if (error) throw error;
  return Boolean(data);
}

/** 편짜기·조편성 인원: 출석 확정 후면 출석자, 없으면 참석 응답자 (FR-A21·B15·B22) */
const eventPlayerSchema = z.object({
  user_id: z.string().uuid(),
  name: z.string(),
  is_placeholder: z.boolean().optional().default(false),
});

export type EventPlayer = z.infer<typeof eventPlayerSchema>;

export async function listEventPlayers(eventId: string): Promise<EventPlayer[]> {
  const { data, error } = await getSupabase().rpc("list_event_players", { p_event_id: eventId });
  if (error) throw error;
  return z.array(eventPlayerSchema).parse(data ?? []);
}

export type TeamSheetGroupInput = {
  group_no: number;
  /** UTC ISO. 비우면 null */
  tee_time: string | null;
  start_course: string | null;
};

export async function saveTeamSheet(payload: {
  sheet_id?: string;
  event_id: string;
  kind?: string;
  mode: "auto" | "manual" | "draft";
  team_count: number;
  slots: TeamSlotInput[];
  constraints?: unknown[];
  seed?: number;
  expected_version?: number;
  /** 골프 조별 티타임·시작 코스 (0055). 보내면 기존 값을 바꾼다 */
  groups?: TeamSheetGroupInput[];
}) {
  const { data, error } = await getSupabase().rpc("save_team_sheet", { p_payload: payload });
  if (error) {
    const msg = error.message ?? "";
    if (msg.includes("CONFLICT_VERSION")) {
      const e = new Error("CONFLICT_VERSION");
      e.name = "CONFLICT_VERSION";
      throw e;
    }
    for (const code of ["FORBIDDEN", "VALIDATION_FAILED"] as const) {
      if (msg.includes(code)) {
        const e = new Error(code);
        e.name = code;
        throw e;
      }
    }
    throw error;
  }
  return saveResultSchema.parse(data);
}

export type GroupRevealMode = "on_finalize" | "scheduled" | "manual";

export async function finalizeTeamSheet(
  sheetId: string,
  reveal?: { mode: GroupRevealMode; at?: string },
): Promise<void> {
  const { error } = await getSupabase().rpc("finalize_team_sheet", {
    p_sheet_id: sheetId,
    p_reveal: reveal ?? {},
  });
  if (error) {
    const msg = error.message ?? "";
    for (const code of ["FORBIDDEN", "VALIDATION_FAILED"] as const) {
      if (msg.includes(code)) {
        const e = new Error(code);
        e.name = code;
        throw e;
      }
    }
    throw error;
  }
}

export async function revealTeamSheet(sheetId: string): Promise<void> {
  const { error } = await getSupabase().rpc("reveal_team_sheet", { p_sheet_id: sheetId });
  if (error) {
    const msg = error.message ?? "";
    if (msg.includes("FORBIDDEN")) {
      const e = new Error("FORBIDDEN");
      e.name = "FORBIDDEN";
      throw e;
    }
    throw error;
  }
}

export type GroupConstraintWire =
  | { type: "same"; a: string; b: string }
  | { type: "diff"; a: string; b: string }
  | { type: "together"; members: string[] }
  | { type: "fix_team"; player_id: string; team_index: number }
  | { type: "captain"; player_id: string }
  | { type: "gender_mix"; mode: "same" | "mixed" };

export async function invokeGroupsBalance(input: {
  event_id: string;
  group_count?: number;
  group_size?: number;
  player_ids: string[];
  constraints?: GroupConstraintWire[];
  seed?: number;
}) {
  const { data, error } = await getSupabase().functions.invoke("groups-balance", { body: input });
  if (error) throw error;
  if (data && typeof data === "object" && "error" in data) {
    const err = data as { error: string; conflicts?: unknown[] };
    const e = new Error(err.error);
    e.name = err.error;
    if (err.conflicts) (e as Error & { conflicts: unknown[] }).conflicts = err.conflicts;
    throw e;
  }
  return groupsBalanceResultSchema.parse(data);
}

export async function listSavedGroupConstraints(clubId: string) {
  const { data, error } = await getSupabase().rpc("list_saved_group_constraints", {
    p_club_id: clubId,
  });
  if (error) throw error;
  return z.array(savedConstraintSchema).parse(data ?? []);
}

export async function invokeTeamsBalance(input: {
  event_id: string;
  kind?: "jokgu_teams" | "golf_groups";
  team_count: number;
  player_ids: string[];
  constraints?: { type: "same" | "diff"; a: string; b: string }[];
  seed?: number;
}) {
  const { data, error } = await getSupabase().functions.invoke("teams-balance", { body: input });
  if (error) throw error;
  if (data && typeof data === "object" && "error" in data) {
    const err = data as { error: string };
    const e = new Error(err.error);
    e.name = err.error;
    throw e;
  }
  return balanceResultSchema.parse(data);
}

export async function loadTeamSheet(
  eventId: string,
  kind: "jokgu_teams" | "golf_groups" = "jokgu_teams",
) {
  const { data, error } = await getSupabase()
    .from("team_sheets")
    .select(
      "id, mode, team_count, seed, version, status, revealed_at, reveal_mode, team_slots(user_id, team_no, is_captain)",
    )
    .eq("event_id", eventId)
    .eq("kind", kind)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data;
}

const groupHandicapSchema = z.object({
  user_id: z.string().uuid(),
  handicap: z.coerce.number().nullable(),
  source: z.string().nullable(),
  provisional: z.boolean(),
  /** can_make_teams만. 미입력이면 null. birth_year 등 다른 민감 필드 없음 (T-055y) */
  gender: z.enum(["male", "female", "other"]).nullable().optional().default(null),
});

export type GroupHandicap = z.infer<typeof groupHandicapSchema>;

/** 참석자별 조편성 핸디(+성별): 대회 고정 핸디 → 일정의 스크린/필드 클럽 핸디캡 (0055·0099 list_group_handicaps) */
export async function listGroupHandicaps(eventId: string): Promise<GroupHandicap[]> {
  const { data, error } = await getSupabase().rpc("list_group_handicaps", { p_event: eventId });
  if (error) throw error;
  return z.array(groupHandicapSchema).parse(data ?? []);
}

const golfEventSchema = z.object({
  tee_time: z.string().nullable(),
  round_kind: z.enum(["screen", "field"]).nullable(),
  course_name: z.string().nullable(),
  place: z
    .object({
      course_labels: z.array(z.string()).nullable(),
      golf_venue_id: z.string().uuid().nullable().optional(),
    })
    .nullable()
    .optional(),
});

export async function getGolfEventInfo(eventId: string) {
  const { data, error } = await getSupabase()
    .from("events")
    .select("tee_time, round_kind, course_name, place:club_places(course_labels, golf_venue_id)")
    .eq("id", eventId)
    .single();
  if (error) throw error;
  const parsed = golfEventSchema.parse(data);
  const venueId = parsed.place?.golf_venue_id ?? null;
  let courses: string[] = [];
  if (venueId) {
    const { data: rows, error: courseError } = await getSupabase()
      .from("golf_venue_courses")
      .select("name, sort, status")
      .eq("venue_id", venueId)
      .eq("status", "active")
      .order("sort");
    if (courseError) throw courseError;
    courses = z
      .array(z.object({ name: z.string() }))
      .parse(rows ?? [])
      .map((r) => r.name);
  }
  return { ...parsed, courses };
}

const golfSheetSchema = z.object({
  id: z.string().uuid(),
  mode: z.enum(["auto", "manual", "draft"]),
  team_count: z.number().int(),
  seed: z.number().nullable(),
  version: z.number().int(),
  status: z.enum(["editing", "final"]),
  revealed_at: z.string().nullable().optional(),
  reveal_mode: z.enum(["on_finalize", "scheduled", "manual"]).nullable().optional(),
  team_slots: z.array(
    z.object({
      user_id: z.string().uuid(),
      team_no: z.number().int(),
      is_captain: z.boolean().nullable().optional(),
    }),
  ),
  team_sheet_groups: z.array(
    z.object({
      group_no: z.number().int(),
      tee_time: z.string().nullable(),
      start_course: z.string().nullable(),
    }),
  ),
});

export type GolfSheet = z.infer<typeof golfSheetSchema>;

export async function loadGolfGroupsSheet(eventId: string): Promise<GolfSheet | null> {
  const { data, error } = await getSupabase()
    .from("team_sheets")
    .select(
      "id, mode, team_count, seed, version, status, revealed_at, reveal_mode, team_slots(user_id, team_no, is_captain), team_sheet_groups(group_no, tee_time, start_course)",
    )
    .eq("event_id", eventId)
    .eq("kind", "golf_groups")
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data ? golfSheetSchema.parse(data) : null;
}

const teamRatingSchema = z.object({
  user_id: z.string().uuid(),
  value: z.coerce.number(),
  provisional: z.boolean(),
});

/** 클럽 족구 실력 점수 (player_ratings, 회원 읽기 RLS). 쓰기는 서버만 */
export async function listTeamRatings(
  clubId: string,
): Promise<Record<string, { value: number; provisional: boolean }>> {
  const { data, error } = await getSupabase()
    .from("player_ratings")
    .select("user_id, value, provisional")
    .eq("club_id", clubId)
    .eq("metric", "elo");
  if (error) throw error;
  return Object.fromEntries(
    z
      .array(teamRatingSchema)
      .parse(data ?? [])
      .map((r) => [r.user_id, { value: r.value, provisional: r.provisional }]),
  );
}

/**
 * 편짜기 편집자 표시와 저장 알림 (05_API §4 `event:{id}:teams`, 03_ARCHITECTURE §6.1).
 * private 채널이라 편짜기 권한은 realtime.messages RLS(0058)가 판정한다.
 * 채널에는 user_id만 싣는다. 이름은 화면이 RLS로 읽은 클럽 회원 명단에서 찾는다.
 */
export function subscribeTeamsChannel(
  eventId: string,
  me: string,
  handlers: { onViewers: (userIds: string[]) => void; onSaved: () => void },
): { notifySaved: () => void; close: () => void } {
  const supabase = getSupabase();
  const channel = supabase.channel(`event:${eventId}:teams`, {
    config: { private: true, presence: { key: me } },
  });
  channel
    .on("presence", { event: "sync" }, () => {
      const ids = Object.keys(channel.presenceState()).filter((id) => id !== me);
      handlers.onViewers(ids);
    })
    .on("broadcast", { event: "saved" }, () => handlers.onSaved())
    .subscribe((status) => {
      if (status === "SUBSCRIBED") void channel.track({ user_id: me });
    });
  return {
    notifySaved: () => {
      void channel.send({ type: "broadcast", event: "saved", payload: {} });
    },
    close: () => {
      void supabase.removeChannel(channel);
    },
  };
}

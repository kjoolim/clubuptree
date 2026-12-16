import type { JokguRules } from "@clubuptree/core";
import { z } from "zod";

import { getSupabase } from "../../lib/supabase/client";
import { needsMyConfirmation } from "./pending";

const idSchema = z.string().uuid();
const statusSchema = z.object({ status: z.string() });

const matchRowSchema = z.object({
  id: z.string().uuid(),
  club_id: z.string().uuid(),
  sport: z.string(),
  status: z.string(),
  played_at: z.string(),
  entered_by: z.string().uuid(),
  auto_confirm_at: z.string().nullable(),
  confirmed_at: z.string().nullable(),
  event_id: z.string().uuid().nullable().optional(),
});

const participantSchema = z.object({
  match_id: z.string().uuid(),
  user_id: z.string().uuid(),
  side: z.number(),
  result: z.number().nullable(),
});

const setSchema = z.object({
  match_id: z.string().uuid(),
  set_no: z.number(),
  side1: z.number(),
  side2: z.number(),
});

const disputeSchema = z.object({
  id: z.string().uuid(),
  match_id: z.string().uuid(),
  opened_by: z.string().uuid(),
  reason: z.string(),
  resolution: z.string().nullable(),
  resolved_at: z.string().nullable(),
});

export type MatchRow = z.infer<typeof matchRowSchema>;
export type MatchParticipant = z.infer<typeof participantSchema>;
export type JokguSet = z.infer<typeof setSchema>;
export type MatchDispute = z.infer<typeof disputeSchema>;

export const jokguMatchPayloadSchema = z.object({
  club_id: z.string().uuid(),
  event_id: z.string().uuid().optional(),
  team_sheet_id: z.string().uuid().optional(),
  played_at: z.string().optional(),
  side1: z.array(z.string().uuid()).min(1),
  side2: z.array(z.string().uuid()).min(1),
  sets: z.array(z.object({ s1: z.number().int(), s2: z.number().int() })).min(1),
  idempotency_key: z.string().uuid(),
});

export type JokguMatchPayload = z.infer<typeof jokguMatchPayloadSchema>;

/** 다시 보내도 결과가 같은 서버 거절 (05_API 1.3). 이 코드면 아웃박스에서 재시도하지 않는다 */
export const PERMANENT_MATCH_ERRORS = ["VALIDATION_FAILED", "FORBIDDEN", "UNAUTHORIZED"] as const;

export async function submitJokguMatch(payload: JokguMatchPayload): Promise<string> {
  const { data, error } = await getSupabase().rpc("submit_jokgu_match", { p_payload: payload });
  if (error) {
    const msg = error.message ?? "";
    const code = PERMANENT_MATCH_ERRORS.find((c) => msg.includes(c));
    const e = new Error(code ?? (msg || "NETWORK"));
    e.name = code ?? "NETWORK";
    throw e;
  }
  return idSchema.parse(data);
}

const jokguSettingsSchema = z.object({
  jokgu_players: z.number().int(),
  jokgu_sets_to_win: z.number().int(),
  jokgu_points_per_set: z.number().int(),
  jokgu_deuce_cap: z.number().int().nullable(),
});

export type JokguClubRules = {
  rules: JokguRules;
  playersPerSide: number;
};

/** 클럽 세트 규칙 (FR-B20). 서버 submit_jokgu_match도 같은 값으로 검증한다 */
export async function getJokguClubRules(clubId: string): Promise<JokguClubRules> {
  const { data, error } = await getSupabase()
    .from("club_settings")
    .select("jokgu_players,jokgu_sets_to_win,jokgu_points_per_set,jokgu_deuce_cap")
    .eq("club_id", clubId)
    .single();
  if (error) throw error;
  const s = jokguSettingsSchema.parse(data);
  return {
    rules: {
      pointsPerSet: s.jokgu_points_per_set,
      setsToWin: s.jokgu_sets_to_win,
      deuceCap: s.jokgu_deuce_cap,
    },
    playersPerSide: s.jokgu_players,
  };
}

const jokguSheetSchema = z.object({
  id: z.string().uuid(),
  event_id: z.string().uuid(),
  team_count: z.number().int(),
  events: z.object({ title: z.string(), starts_at: z.string() }),
  team_slots: z.array(z.object({ user_id: z.string().uuid(), team_no: z.number().int() })),
});

export type JokguTeamSheet = {
  id: string;
  eventId: string;
  eventTitle: string;
  teamCount: number;
  /** 팀 번호(1부터) → 회원 id */
  teams: Record<number, string[]>;
};

/**
 * 족구 편성 불러오기. eventId가 있으면 그 일정의 편성, 없으면 [from, to) 사이에 시작하는
 * 일정의 가장 최근 편성 (오늘 편성).
 */
export async function findJokguTeamSheet(input: {
  clubId: string;
  eventId?: string;
  from: string;
  to: string;
}): Promise<JokguTeamSheet | null> {
  let query = getSupabase()
    .from("team_sheets")
    .select("id,event_id,team_count,events!inner(title,starts_at),team_slots(user_id,team_no)")
    .eq("club_id", input.clubId)
    .eq("kind", "jokgu_teams");
  query = input.eventId
    ? query.eq("event_id", input.eventId)
    : query.gte("events.starts_at", input.from).lt("events.starts_at", input.to);
  const { data, error } = await query
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const sheet = jokguSheetSchema.parse(data);
  const teams: Record<number, string[]> = {};
  for (const slot of sheet.team_slots) {
    (teams[slot.team_no] ??= []).push(slot.user_id);
  }
  return {
    id: sheet.id,
    eventId: sheet.event_id,
    eventTitle: sheet.events.title,
    teamCount: sheet.team_count,
    teams,
  };
}

const ratingSchema = z.object({ user_id: z.string().uuid(), value: z.coerce.number() });

/** 회원별 실력 점수(elo). 기록이 없는 회원은 빠진다 */
export async function listEloRatings(clubId: string): Promise<Record<string, number>> {
  const { data, error } = await getSupabase()
    .from("player_ratings")
    .select("user_id,value")
    .eq("club_id", clubId)
    .eq("metric", "elo");
  if (error) throw error;
  return Object.fromEntries(
    z
      .array(ratingSchema)
      .parse(data ?? [])
      .map((r) => [r.user_id, r.value]),
  );
}

export async function submitGolfRound(payload: {
  club_id: string;
  event_id?: string;
  played_at?: string;
  round_kind: "screen" | "field";
  course_name: string;
  holes: 9 | 18;
  par: number;
  venue_id?: string;
  front_course_id?: string;
  back_course_id?: string;
  scores: {
    user_id: string;
    gross: number;
    hole_scores?: number[];
    mulligans_used?: number;
  }[];
  local_rules_applied?: { rule_id: string; value?: unknown }[];
  idempotency_key: string;
}): Promise<string> {
  const { data, error } = await getSupabase().rpc("submit_golf_round", { p_payload: payload });
  if (error) {
    const msg = error.message ?? "";
    if (msg.includes("VALIDATION_FAILED")) {
      const e = new Error("VALIDATION_FAILED");
      e.name = "VALIDATION_FAILED";
      throw e;
    }
    throw error;
  }
  return idSchema.parse(data);
}

export async function confirmMatch(matchId: string): Promise<{ status: string }> {
  const { data, error } = await getSupabase().rpc("confirm_match", { p_match_id: matchId });
  if (error) throw error;
  return statusSchema.parse(data);
}

export async function disputeMatch(matchId: string, reason: string): Promise<string> {
  const { data, error } = await getSupabase().rpc("dispute_match", {
    p_match_id: matchId,
    p_reason: reason,
  });
  if (error) throw error;
  return idSchema.parse(data);
}

export async function resolveDispute(
  disputeId: string,
  resolution: "upheld" | "corrected" | "voided",
  correctedPayload?: { sets: { s1: number; s2: number }[] },
): Promise<{ status: string }> {
  const { data, error } = await getSupabase().rpc("resolve_dispute", {
    p_dispute_id: disputeId,
    p_resolution: resolution,
    p_corrected_payload: correctedPayload ?? null,
  });
  if (error) throw error;
  return statusSchema.parse(data);
}

export async function listClubMatches(clubId: string, limit = 30): Promise<MatchRow[]> {
  const { data, error } = await getSupabase()
    .from("matches")
    .select("id,club_id,sport,status,played_at,entered_by,auto_confirm_at,confirmed_at")
    .eq("club_id", clubId)
    .order("played_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return z.array(matchRowSchema).parse(data ?? []);
}

/** 하단 기록 탭 배지 (목업 Record 탭 숫자): 내가 확인해야 하는 경기 수 */
export async function countMyPendingConfirmations(clubId: string, userId: string): Promise<number> {
  const { data, error } = await getSupabase()
    .from("matches")
    .select("status,entered_by,sport,match_participants(user_id,side)")
    .eq("club_id", clubId)
    .eq("status", "pending");
  if (error) throw error;
  const rows = z
    .array(
      z.object({
        status: z.string(),
        entered_by: z.string().uuid(),
        sport: z.string(),
        match_participants: z.array(z.object({ user_id: z.string().uuid(), side: z.number() })),
      }),
    )
    .parse(data ?? []);
  return rows.filter((m) =>
    needsMyConfirmation({
      status: m.status,
      enteredBy: m.entered_by,
      mySide: m.match_participants.find((p) => p.user_id === userId)?.side ?? null,
      enteredSide: m.match_participants.find((p) => p.user_id === m.entered_by)?.side ?? null,
      userId,
      sport: m.sport,
    }),
  ).length;
}

export async function getMatch(matchId: string): Promise<MatchRow> {
  const { data, error } = await getSupabase()
    .from("matches")
    .select("id,club_id,sport,status,played_at,entered_by,auto_confirm_at,confirmed_at,event_id")
    .eq("id", matchId)
    .single();
  if (error) throw error;
  return matchRowSchema.parse(data);
}

const scoreEntryLogSchema = z.object({
  id: z.string().uuid(),
  target_user_id: z.string().uuid(),
  entered_by: z.string().uuid(),
  entered_by_name: z.string(),
  before_gross: z.number().int().nullable(),
  after_gross: z.number().int().nullable(),
  created_at: z.string(),
});

export type GolfScoreEntryLog = z.infer<typeof scoreEntryLogSchema>;

/** 내 스코어(또는 운영진) 입력 기록 — ○○님이 입력함 */
export async function listMyGolfScoreEntryLogs(matchId: string): Promise<GolfScoreEntryLog[]> {
  const { data, error } = await getSupabase().rpc("list_my_golf_score_entry_logs", {
    p_match_id: matchId,
  });
  if (error) throw error;
  return z.array(scoreEntryLogSchema).parse(data ?? []);
}

export async function listMemberOcrGroup(eventId: string): Promise<{
  clubId: string;
  enabled: boolean;
  attendees: { user_id: string; name: string }[];
}> {
  const { data, error } = await getSupabase().rpc("list_member_ocr_group", {
    p_event_id: eventId,
  });
  if (error) throw error;
  const parsed = z
    .object({
      club_id: z.string().uuid(),
      enabled: z.boolean(),
      attendees: z.array(z.object({ user_id: z.string().uuid(), name: z.string() })),
    })
    .parse(data);
  return {
    clubId: parsed.club_id,
    enabled: parsed.enabled,
    attendees: parsed.attendees,
  };
}

export async function getMemberScorecardOcrEnabled(clubId: string): Promise<boolean> {
  const { data, error } = await getSupabase()
    .from("club_settings")
    .select("member_scorecard_ocr_enabled")
    .eq("club_id", clubId)
    .single();
  if (error) throw error;
  return z.object({ member_scorecard_ocr_enabled: z.boolean() }).parse(data)
    .member_scorecard_ocr_enabled;
}

const golfRoundSchema = z.object({
  round_kind: z.enum(["screen", "field"]),
  course_name: z.string(),
  holes: z.number().int(),
  par: z.number().int(),
  /** 저장 시점 홀 파 스냅샷 (0105). 표시 시 get_course_holes보다 우선 */
  hole_pars: z.array(z.number().int()).nullable().optional(),
  venue_id: z.string().uuid().nullable().optional(),
  front_course_id: z.string().uuid().nullable().optional(),
  back_course_id: z.string().uuid().nullable().optional(),
});

const golfScoreSchema = z.object({
  user_id: z.string().uuid(),
  gross: z.number().int(),
  hole_scores: z.array(z.number().int()).nullable().optional(),
  mulligans_used: z.number().int().optional(),
});

export type GolfRoundRow = z.infer<typeof golfRoundSchema>;
export type GolfScoreRow = z.infer<typeof golfScoreSchema>;

/** SCR-204 골프: 코스·홀·파 (FR-B10) */
export async function getGolfRound(matchId: string): Promise<GolfRoundRow | null> {
  const { data, error } = await getSupabase()
    .from("golf_rounds")
    .select("round_kind,course_name,holes,par,hole_pars,venue_id,front_course_id,back_course_id")
    .eq("match_id", matchId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return golfRoundSchema.parse(data);
}

export async function listGolfScores(matchId: string): Promise<GolfScoreRow[]> {
  const { data, error } = await getSupabase()
    .from("golf_scores")
    .select("user_id,gross,hole_scores,mulligans_used")
    .eq("match_id", matchId);
  if (error) throw error;
  return z.array(golfScoreSchema).parse(data ?? []);
}

const courseNameSchema = z.object({
  id: z.string().uuid(),
  name: z.string().optional(),
});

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

export type CourseHolesRow = z.infer<typeof courseHolesRpcSchema>;

/** 코스 홀 파·핸디 (get_course_holes · override 반영). CLU-177/179 */
/** 필드 라운드에 골프장·OUT/IN 코스 지정 (0114, CLU-207). 스냅샷은 유지 */
export async function setGolfRoundCourses(input: {
  matchId: string;
  venueId: string;
  frontCourseId: string;
  backCourseId?: string | null;
}): Promise<string> {
  const { data, error } = await getSupabase().rpc("set_golf_round_courses", {
    p_match_id: input.matchId,
    p_venue_id: input.venueId,
    p_front_course_id: input.frontCourseId,
    p_back_course_id: input.backCourseId ?? null,
  });
  if (error) {
    const msg = error.message ?? "";
    if (msg.includes("FORBIDDEN")) {
      const e = new Error("FORBIDDEN");
      e.name = "FORBIDDEN";
      throw e;
    }
    if (msg.includes("VALIDATION_FAILED")) {
      const e = new Error("VALIDATION_FAILED");
      e.name = "VALIDATION_FAILED";
      throw e;
    }
    throw error;
  }
  return z.string().uuid().parse(data);
}

export async function getCourseHoles(
  courseId: string,
  clubId?: string | null,
): Promise<CourseHolesRow | null> {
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

async function fetchCourseHolesSafe(
  courseId: string | null | undefined,
  clubId: string | null | undefined,
): Promise<number[] | null> {
  if (!courseId) return null;
  try {
    const row = await getCourseHoles(courseId, clubId);
    return row?.hole_pars ?? null;
  } catch {
    return null;
  }
}

/** 라운드에 연결된 코스의 hole_pars(RPC)·이름. 스냅샷이 없을 때 폴백 (SCR-204) */
export async function getCourseHolePars(
  frontId: string | null | undefined,
  backId: string | null | undefined,
  clubId?: string | null,
): Promise<{
  front: number[] | null;
  back: number[] | null;
  frontName: string | null;
  backName: string | null;
}> {
  const empty = { front: null, back: null, frontName: null, backName: null };
  const ids = [frontId, backId].filter((x): x is string => !!x);
  if (!ids.length) return empty;

  const [frontPars, backPars, nameResult] = await Promise.all([
    fetchCourseHolesSafe(frontId, clubId),
    fetchCourseHolesSafe(backId, clubId),
    getSupabase().from("golf_venue_courses").select("id,name").in("id", ids),
  ]);
  if (nameResult.error) throw nameResult.error;

  const names = z.array(courseNameSchema).safeParse(nameResult.data ?? []);
  const byId = names.success
    ? Object.fromEntries(names.data.map((r) => [r.id, r]))
    : ({} as Record<string, z.infer<typeof courseNameSchema>>);

  return {
    front: frontPars,
    back: backPars,
    frontName: frontId ? (byId[frontId]?.name ?? null) : null,
    backName: backId ? (byId[backId]?.name ?? null) : null,
  };
}

export async function editGolfScores(
  matchId: string,
  scores: {
    user_id: string;
    gross: number;
    hole_scores?: number[] | null;
    mulligans_used?: number;
  }[],
  reason?: string | null,
): Promise<void> {
  const { error } = await getSupabase().rpc("edit_golf_scores", {
    p_match_id: matchId,
    p_scores: scores,
    p_reason: reason ?? null,
  });
  if (error) throw error;
}

export async function listMatchParticipants(matchId: string): Promise<MatchParticipant[]> {
  const { data, error } = await getSupabase()
    .from("match_participants")
    .select("match_id,user_id,side,result")
    .eq("match_id", matchId);
  if (error) throw error;
  return z.array(participantSchema).parse(data ?? []);
}

export async function listJokguSets(matchId: string): Promise<JokguSet[]> {
  const { data, error } = await getSupabase()
    .from("jokgu_sets")
    .select("match_id,set_no,side1,side2")
    .eq("match_id", matchId)
    .order("set_no");
  if (error) throw error;
  return z.array(setSchema).parse(data ?? []);
}

export async function getOpenDispute(matchId: string): Promise<MatchDispute | null> {
  const { data, error } = await getSupabase()
    .from("match_disputes")
    .select("id,match_id,opened_by,reason,resolution,resolved_at")
    .eq("match_id", matchId)
    .is("resolved_at", null)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return disputeSchema.parse(data);
}

export async function editConfirmedMatch(
  matchId: string,
  payload: { sets: { s1: number; s2: number }[]; played_at?: string },
  reason: string,
): Promise<void> {
  const { error } = await getSupabase().rpc("edit_confirmed_match", {
    p_match_id: matchId,
    p_payload: payload,
    p_reason: reason,
  });
  if (error) throw error;
}

export async function voidMatch(matchId: string, reason: string): Promise<void> {
  const { error } = await getSupabase().rpc("void_match", {
    p_match_id: matchId,
    p_reason: reason,
  });
  if (error) throw error;
}

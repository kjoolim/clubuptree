import { z } from 'zod';

import { getSupabase } from '../../lib/supabase/client';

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
    }),
  ),
  spread: z.number(),
  repeat_pairs: z.number(),
  constraint_violations: z.number(),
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
  const { data, error } = await getSupabase().rpc('can_make_teams', { p_event: eventId });
  if (error) throw error;
  return Boolean(data);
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
  mode: 'auto' | 'manual' | 'draft';
  team_count: number;
  slots: TeamSlotInput[];
  constraints?: unknown[];
  seed?: number;
  expected_version?: number;
  /** 골프 조별 티타임·시작 코스 (0055). 보내면 기존 값을 바꾼다 */
  groups?: TeamSheetGroupInput[];
}) {
  const { data, error } = await getSupabase().rpc('save_team_sheet', { p_payload: payload });
  if (error) {
    const msg = error.message ?? '';
    if (msg.includes('CONFLICT_VERSION')) {
      const e = new Error('CONFLICT_VERSION');
      e.name = 'CONFLICT_VERSION';
      throw e;
    }
    for (const code of ['FORBIDDEN', 'VALIDATION_FAILED'] as const) {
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

export async function finalizeTeamSheet(sheetId: string): Promise<void> {
  const { error } = await getSupabase().rpc('finalize_team_sheet', { p_sheet_id: sheetId });
  if (error) throw error;
}

export type GroupConstraintWire =
  | { type: 'same'; a: string; b: string }
  | { type: 'diff'; a: string; b: string }
  | { type: 'together'; members: string[] }
  | { type: 'fix_team'; player_id: string; team_index: number }
  | { type: 'captain'; player_id: string };

export async function invokeGroupsBalance(input: {
  event_id: string;
  group_count?: number;
  group_size?: number;
  player_ids: string[];
  constraints?: GroupConstraintWire[];
  seed?: number;
}) {
  const { data, error } = await getSupabase().functions.invoke('groups-balance', { body: input });
  if (error) throw error;
  if (data && typeof data === 'object' && 'error' in data) {
    const err = data as { error: string; conflicts?: unknown[] };
    const e = new Error(err.error);
    e.name = err.error;
    if (err.conflicts) (e as Error & { conflicts: unknown[] }).conflicts = err.conflicts;
    throw e;
  }
  return groupsBalanceResultSchema.parse(data);
}

export async function listSavedGroupConstraints(clubId: string) {
  const { data, error } = await getSupabase().rpc('list_saved_group_constraints', {
    p_club_id: clubId,
  });
  if (error) throw error;
  return z.array(savedConstraintSchema).parse(data ?? []);
}

export async function invokeTeamsBalance(input: {
  event_id: string;
  kind?: 'jokgu_teams' | 'golf_groups';
  team_count: number;
  player_ids: string[];
  constraints?: { type: 'same' | 'diff'; a: string; b: string }[];
  seed?: number;
}) {
  const { data, error } = await getSupabase().functions.invoke('teams-balance', { body: input });
  if (error) throw error;
  if (data && typeof data === 'object' && 'error' in data) {
    const err = data as { error: string };
    const e = new Error(err.error);
    e.name = err.error;
    throw e;
  }
  return balanceResultSchema.parse(data);
}

export async function loadTeamSheet(eventId: string, kind: 'jokgu_teams' | 'golf_groups' = 'jokgu_teams') {
  const { data, error } = await getSupabase()
    .from('team_sheets')
    .select('id, mode, team_count, seed, version, status, team_slots(user_id, team_no, is_captain)')
    .eq('event_id', eventId)
    .eq('kind', kind)
    .order('updated_at', { ascending: false })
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
});

export type GroupHandicap = z.infer<typeof groupHandicapSchema>;

/** 참석자별 조편성 핸디: 대회 고정 핸디 → 일정의 스크린/필드 클럽 핸디캡 (0055 list_group_handicaps) */
export async function listGroupHandicaps(eventId: string): Promise<GroupHandicap[]> {
  const { data, error } = await getSupabase().rpc('list_group_handicaps', { p_event: eventId });
  if (error) throw error;
  return z.array(groupHandicapSchema).parse(data ?? []);
}

const golfEventSchema = z.object({
  tee_time: z.string().nullable(),
  round_kind: z.enum(['screen', 'field']).nullable(),
  course_name: z.string().nullable(),
});

export async function getGolfEventInfo(eventId: string) {
  const { data, error } = await getSupabase()
    .from('events')
    .select('tee_time, round_kind, course_name')
    .eq('id', eventId)
    .single();
  if (error) throw error;
  return golfEventSchema.parse(data);
}

const golfSheetSchema = z.object({
  id: z.string().uuid(),
  mode: z.enum(['auto', 'manual', 'draft']),
  team_count: z.number().int(),
  seed: z.number().nullable(),
  version: z.number().int(),
  status: z.enum(['editing', 'final']),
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
    .from('team_sheets')
    .select(
      'id, mode, team_count, seed, version, status, team_slots(user_id, team_no, is_captain), team_sheet_groups(group_no, tee_time, start_course)',
    )
    .eq('event_id', eventId)
    .eq('kind', 'golf_groups')
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data ? golfSheetSchema.parse(data) : null;
}

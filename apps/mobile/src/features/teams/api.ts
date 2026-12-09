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
}) {
  const { data, error } = await getSupabase().rpc('save_team_sheet', { p_payload: payload });
  if (error) {
    const msg = error.message ?? '';
    if (msg.includes('CONFLICT_VERSION')) {
      const e = new Error('CONFLICT_VERSION');
      e.name = 'CONFLICT_VERSION';
      throw e;
    }
    if (msg.includes('FORBIDDEN')) {
      const e = new Error('FORBIDDEN');
      e.name = 'FORBIDDEN';
      throw e;
    }
    throw error;
  }
  return saveResultSchema.parse(data);
}

export async function finalizeTeamSheet(sheetId: string): Promise<void> {
  const { error } = await getSupabase().rpc('finalize_team_sheet', { p_sheet_id: sheetId });
  if (error) throw error;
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

export async function loadTeamSheet(eventId: string) {
  const { data, error } = await getSupabase()
    .from('team_sheets')
    .select('id, mode, team_count, seed, version, status, team_slots(user_id, team_no, is_captain)')
    .eq('event_id', eventId)
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data;
}

import { z } from 'zod';

import { getSupabase } from '../../lib/supabase/client';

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

export async function submitJokguMatch(payload: {
  club_id: string;
  event_id?: string;
  team_sheet_id?: string;
  played_at?: string;
  side1: string[];
  side2: string[];
  sets: { s1: number; s2: number }[];
  idempotency_key: string;
}): Promise<string> {
  const { data, error } = await getSupabase().rpc('submit_jokgu_match', { p_payload: payload });
  if (error) {
    const msg = error.message ?? '';
    if (msg.includes('VALIDATION_FAILED')) {
      const e = new Error('VALIDATION_FAILED');
      e.name = 'VALIDATION_FAILED';
      throw e;
    }
    throw error;
  }
  return idSchema.parse(data);
}

export async function submitGolfRound(payload: {
  club_id: string;
  event_id?: string;
  played_at?: string;
  round_kind: 'screen' | 'field';
  course_name: string;
  holes: 9 | 18;
  par: number;
  scores: {
    user_id: string;
    gross: number;
    hole_scores?: number[];
    mulligans_used?: number;
  }[];
  local_rules_applied?: { rule_id: string; value?: unknown }[];
  idempotency_key: string;
}): Promise<string> {
  const { data, error } = await getSupabase().rpc('submit_golf_round', { p_payload: payload });
  if (error) {
    const msg = error.message ?? '';
    if (msg.includes('VALIDATION_FAILED')) {
      const e = new Error('VALIDATION_FAILED');
      e.name = 'VALIDATION_FAILED';
      throw e;
    }
    throw error;
  }
  return idSchema.parse(data);
}

export async function confirmMatch(matchId: string): Promise<{ status: string }> {
  const { data, error } = await getSupabase().rpc('confirm_match', { p_match_id: matchId });
  if (error) throw error;
  return statusSchema.parse(data);
}

export async function disputeMatch(matchId: string, reason: string): Promise<string> {
  const { data, error } = await getSupabase().rpc('dispute_match', {
    p_match_id: matchId,
    p_reason: reason,
  });
  if (error) throw error;
  return idSchema.parse(data);
}

export async function resolveDispute(
  disputeId: string,
  resolution: 'upheld' | 'corrected' | 'voided',
  correctedPayload?: { sets: { s1: number; s2: number }[] },
): Promise<{ status: string }> {
  const { data, error } = await getSupabase().rpc('resolve_dispute', {
    p_dispute_id: disputeId,
    p_resolution: resolution,
    p_corrected_payload: correctedPayload ?? null,
  });
  if (error) throw error;
  return statusSchema.parse(data);
}

export async function listClubMatches(clubId: string, limit = 30): Promise<MatchRow[]> {
  const { data, error } = await getSupabase()
    .from('matches')
    .select('id,club_id,sport,status,played_at,entered_by,auto_confirm_at,confirmed_at')
    .eq('club_id', clubId)
    .order('played_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return z.array(matchRowSchema).parse(data ?? []);
}

export async function getMatch(matchId: string): Promise<MatchRow> {
  const { data, error } = await getSupabase()
    .from('matches')
    .select('id,club_id,sport,status,played_at,entered_by,auto_confirm_at,confirmed_at')
    .eq('id', matchId)
    .single();
  if (error) throw error;
  return matchRowSchema.parse(data);
}

export async function listMatchParticipants(matchId: string): Promise<MatchParticipant[]> {
  const { data, error } = await getSupabase()
    .from('match_participants')
    .select('match_id,user_id,side,result')
    .eq('match_id', matchId);
  if (error) throw error;
  return z.array(participantSchema).parse(data ?? []);
}

export async function listJokguSets(matchId: string): Promise<JokguSet[]> {
  const { data, error } = await getSupabase()
    .from('jokgu_sets')
    .select('match_id,set_no,side1,side2')
    .eq('match_id', matchId)
    .order('set_no');
  if (error) throw error;
  return z.array(setSchema).parse(data ?? []);
}

export async function getOpenDispute(matchId: string): Promise<MatchDispute | null> {
  const { data, error } = await getSupabase()
    .from('match_disputes')
    .select('id,match_id,opened_by,reason,resolution,resolved_at')
    .eq('match_id', matchId)
    .is('resolved_at', null)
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
  const { error } = await getSupabase().rpc('edit_confirmed_match', {
    p_match_id: matchId,
    p_payload: payload,
    p_reason: reason,
  });
  if (error) throw error;
}

export async function voidMatch(matchId: string, reason: string): Promise<void> {
  const { error } = await getSupabase().rpc('void_match', {
    p_match_id: matchId,
    p_reason: reason,
  });
  if (error) throw error;
}

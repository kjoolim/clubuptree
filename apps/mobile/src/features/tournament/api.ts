import { z } from 'zod';

import { getSupabase } from '../../lib/supabase/client';

const idListSchema = z.array(z.string().uuid());

const standingRowSchema = z.object({
  rank: z.number(),
  user_id: z.string().uuid(),
  name: z.string(),
  gross: z.number(),
  handicap: z.union([z.number(), z.string()]).transform((v) => Number(v)),
  handicap_metric: z.string().optional(),
  handicap_applied: z
    .array(
      z.object({
        rule_id: z.string(),
        label: z.string(),
        delta: z.union([z.number(), z.string()]).transform((v) => Number(v)),
      }),
    )
    .optional(),
  net: z.number(),
});

export type TournamentStandingRow = z.infer<typeof standingRowSchema>;

const existingScoreSchema = z.object({
  user_id: z.string().uuid(),
  gross: z.number(),
  match_id: z.string().uuid(),
});

export type BulkGolfMatchPayload = {
  played_at?: string;
  round_kind: 'screen' | 'field';
  course_name: string;
  holes: 9 | 18;
  par: number;
  scores: { user_id: string; gross: number }[];
  idempotency_key: string;
};

export async function submitBulkResults(
  eventId: string,
  matches: BulkGolfMatchPayload[],
): Promise<string[]> {
  const { data, error } = await getSupabase().rpc('submit_bulk_results', {
    p_event_id: eventId,
    p_matches: matches,
  });
  if (error) {
    const msg = error.message ?? '';
    if (msg.includes('VALIDATION_FAILED')) {
      const e = new Error('VALIDATION_FAILED');
      e.name = 'VALIDATION_FAILED';
      throw e;
    }
    if (msg.includes('FORBIDDEN')) {
      const e = new Error('FORBIDDEN');
      e.name = 'FORBIDDEN';
      throw e;
    }
    throw error;
  }
  return idListSchema.parse(data ?? []);
}

const bulkScorecardResultSchema = z.object({
  match_ids: z.array(z.string().uuid()),
  created: z.number(),
  overwritten: z.number(),
});

export type BulkScorecardPayload = {
  round_kind: 'screen' | 'field';
  course_name: string;
  holes: 9 | 18;
  par: number;
  overwrite?: boolean;
  played_at?: string;
  venue_id?: string | null;
  front_course_id?: string | null;
  back_course_id?: string | null;
  rows: {
    user_id: string;
    gross: number;
    hole_scores?: number[] | null;
  }[];
};

export type BulkScorecardResult = z.infer<typeof bulkScorecardResultSchema>;

function mapBulkRpcError(error: { message?: string }): never {
  const msg = error.message ?? '';
  if (msg.includes('NEED_OVERWRITE')) {
    const e = new Error('NEED_OVERWRITE');
    e.name = 'NEED_OVERWRITE';
    throw e;
  }
  if (msg.includes('VALIDATION_FAILED')) {
    const e = new Error('VALIDATION_FAILED');
    e.name = 'VALIDATION_FAILED';
    throw e;
  }
  if (msg.includes('FORBIDDEN')) {
    const e = new Error('FORBIDDEN');
    e.name = 'FORBIDDEN';
    throw e;
  }
  throw error;
}

/** 엑셀/홀별 일괄 저장 (CLU-181 · submit_bulk_scorecard) */
export async function submitBulkScorecard(
  eventId: string,
  payload: BulkScorecardPayload,
): Promise<BulkScorecardResult> {
  const { data, error } = await getSupabase().rpc('submit_bulk_scorecard', {
    p_event_id: eventId,
    p_payload: payload,
  });
  if (error) mapBulkRpcError(error);
  return bulkScorecardResultSchema.parse(data);
}

export async function getTournamentStandings(
  eventId: string,
  mode: 'gross' | 'net',
): Promise<TournamentStandingRow[]> {
  const { data, error } = await getSupabase().rpc('get_tournament_standings', {
    p_event_id: eventId,
    p_mode: mode,
  });
  if (error) throw error;
  return z.array(standingRowSchema).parse(data ?? []);
}

export async function listEventGolfScores(eventId: string) {
  const { data, error } = await getSupabase()
    .from('matches')
    .select('id, golf_scores(user_id, gross)')
    .eq('event_id', eventId)
    .eq('sport', 'golf')
    .eq('status', 'confirmed');
  if (error) throw error;
  const rows: { user_id: string; gross: number; match_id: string }[] = [];
  for (const m of data ?? []) {
    const matchId = (m as { id: string }).id;
    const scores = (m as { golf_scores: { user_id: string; gross: number }[] | null }).golf_scores ?? [];
    for (const s of scores) {
      rows.push({ user_id: s.user_id, gross: s.gross, match_id: matchId });
    }
  }
  return z.array(existingScoreSchema).parse(rows);
}
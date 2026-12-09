import { z } from 'zod';

import { getSupabase } from '../../lib/supabase/client';

const idSchema = z.string().uuid();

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

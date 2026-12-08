import { z } from 'zod';

import { getSupabaseConfig } from '../../lib/env';
import { getSupabase } from '../../lib/supabase/client';

const createdSchema = z.array(z.object({ user_id: z.string().uuid() }));

export async function rosterAdd(
  clubId: string,
  members: Array<{
    display_name: string;
    birth_year?: number;
    gender?: 'male' | 'female' | 'other';
    joined_year?: number;
    tags?: string[];
    memo?: string;
  }>,
) {
  const { url, anonKey } = getSupabaseConfig();
  const supabase = getSupabase();
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData.session?.access_token;
  if (!token) throw new Error('NOT_AUTHENTICATED');

  const res = await fetch(`${url}/functions/v1/roster-add`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: anonKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ club_id: clubId, members }),
  });
  if (!res.ok) {
    throw new Error(`ROSTER_ADD_FAILED:${res.status}`);
  }
  return createdSchema.parse(await res.json());
}

export async function createRosterLink(clubId: string, userId: string, expiresInDays = 14) {
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc('create_roster_link', {
    p_club_id: clubId,
    p_user_id: userId,
    p_expires_in_days: expiresInDays,
  });
  if (error) throw error;
  return z.object({ id: z.string().uuid(), url: z.string() }).parse(data);
}

export async function claimRosterMember(token: string) {
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc('claim_roster_member', { p_token: token });
  if (error) throw error;
  return z.object({ club_id: z.string().uuid(), merged: z.literal(true) }).parse(data);
}

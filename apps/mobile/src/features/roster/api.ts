import { z } from 'zod';

import { getSupabaseConfig } from '../../lib/env';
import { getSupabase } from '../../lib/supabase/client';

const createdSchema = z.array(z.object({ user_id: z.string().uuid() }));

const rosterMemberSchema = z.object({
  user_id: z.string().uuid(),
  name: z.string(),
  birth_year: z.number().nullable().optional(),
  gender: z.enum(['male', 'female', 'other']).nullable().optional(),
  joined_year: z.number().nullable().optional(),
});

const rosterLinkSchema = z.object({
  id: z.string().uuid(),
  url: z.string(),
});

const claimPreviewSchema = z.object({
  club_id: z.string().uuid(),
  club_name: z.string(),
  member_name: z.string(),
  expires_at: z.string(),
});

export type RosterMember = z.infer<typeof rosterMemberSchema>;
export type RosterClaimPreview = z.infer<typeof claimPreviewSchema>;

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

/** T-019a / FR-A22: 운영진이 명부(자리) 회원 목록을 본다 */
export async function listRosterMembers(clubId: string) {
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc('list_roster_members', { p_club_id: clubId });
  if (error) throw error;
  return z.array(rosterMemberSchema).parse(data ?? []);
}

export async function createRosterLink(clubId: string, userId: string, expiresInDays = 14) {
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc('create_roster_link', {
    p_club_id: clubId,
    p_user_id: userId,
    p_expires_in_days: expiresInDays,
  });
  if (error) throw error;
  return rosterLinkSchema.parse(data);
}

/** SCR-432: 연결 전 이름·클럽 확인 (로그인 전에도 호출 가능) */
export async function previewRosterClaim(token: string) {
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc('preview_roster_claim', { p_token: token });
  if (error) throw error;
  return claimPreviewSchema.parse(data);
}

export async function claimRosterMember(token: string) {
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc('claim_roster_member', { p_token: token });
  if (error) throw error;
  return z.object({ club_id: z.string().uuid(), merged: z.literal(true) }).parse(data);
}

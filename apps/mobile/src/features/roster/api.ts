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
export type MemberGender = 'male' | 'female' | 'other';

const memberPrivateSchema = z.object({
  birth_year: z.number().nullable().optional(),
  gender: z.enum(['male', 'female', 'other']).nullable().optional(),
  joined_year: z.number().nullable().optional(),
  tags: z.array(z.string()).optional().default([]),
  memo: z.string().nullable().optional(),
});

export type MemberPrivate = z.infer<typeof memberPrivateSchema>;

export type MemberPrivatePatch = {
  birth_year?: number;
  gender?: MemberGender;
  joined_year?: number;
  tags?: string[];
  memo?: string | null;
};

export async function rosterAdd(
  clubId: string,
  members: Array<{
    display_name: string;
    birth_year?: number;
    gender?: MemberGender;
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

/** 운영진·본인 읽기 (RLS P11). 행이 없으면 빈 값 */
export async function getMemberPrivate(clubId: string, userId: string): Promise<MemberPrivate> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('member_private')
    .select('birth_year, gender, joined_year, tags, memo')
    .eq('club_id', clubId)
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return { tags: [] };
  return memberPrivateSchema.parse(data);
}

const memberPrivateListRowSchema = z.object({
  user_id: z.string().uuid(),
  birth_year: z.number().nullable().optional(),
  gender: z.enum(['male', 'female', 'other']).nullable().optional(),
  joined_year: z.number().nullable().optional(),
});

export type MemberPrivateListRow = z.infer<typeof memberPrivateListRowSchema>;

/** SCR-431: 클럽 전체 개인 항목(운영진 select, RLS P11) — 가입·미가입 메타 합치기용 */
export async function listClubMemberPrivateFields(
  clubId: string,
): Promise<MemberPrivateListRow[]> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('member_private')
    .select('user_id, birth_year, gender, joined_year')
    .eq('club_id', clubId);
  if (error) throw error;
  return z.array(memberPrivateListRowSchema).parse(data ?? []);
}

/**
 * FR-A21·B16: 운영진만. patch에 없는 키는 coalesce로 유지.
 * tags를 넣지 않으면 RPC가 []로 덮어쓰므로, 호출 쪽에서 기존 tags를 함께 보낸다.
 * gender·연도를 null로 지울 수는 없음(0009 coalesce) — 문서 메모 참고.
 */
export async function updateMemberPrivate(
  clubId: string,
  userId: string,
  patch: MemberPrivatePatch,
) {
  const supabase = getSupabase();
  const { error } = await supabase.rpc('update_member_private', {
    p_club_id: clubId,
    p_user_id: userId,
    p_patch: patch,
  });
  if (error) throw error;
}

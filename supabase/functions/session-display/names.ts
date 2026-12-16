// T-136: service role로 표시 이름만 조회 (list_club_members는 auth.uid() 회원 검사 → FORBIDDEN)
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

export type MemberNameRow = {
  user_id: string;
  display_name: string | null;
};

export type ProfileNickRow = {
  id: string;
  nickname: string | null;
  is_placeholder?: boolean | null;
};

/** coalesce(display_name, nickname) — 전화·실명·avatar 등 다른 열 금지 */
export function buildDisplayNames(
  members: MemberNameRow[],
  profiles: ProfileNickRow[],
): Map<string, string> {
  const nick = new Map<string, string>();
  for (const p of profiles) {
    const n = (p.nickname ?? '').trim();
    if (n) nick.set(p.id, n);
  }
  const out = new Map<string, string>();
  for (const m of members) {
    const dn = (m.display_name ?? '').trim();
    out.set(m.user_id, dn || nick.get(m.user_id) || '—');
  }
  return out;
}

/**
 * service role 클라이언트로 활성 회원 표시 이름만 읽는다.
 * list_club_members RPC는 is_club_member(auth.uid())라 service role에서 FORBIDDEN.
 */
export async function fetchClubDisplayNames(
  admin: SupabaseClient,
  clubId: string,
): Promise<Map<string, string>> {
  const { data: members, error: memErr } = await admin
    .from('club_members')
    .select('user_id, display_name')
    .eq('club_id', clubId)
    .eq('status', 'active');
  if (memErr) throw memErr;

  const rows = (members ?? []) as MemberNameRow[];
  const ids = rows.map((r) => r.user_id);
  if (ids.length === 0) return new Map();

  const { data: profiles, error: profErr } = await admin
    .from('profiles')
    .select('id, nickname')
    .in('id', ids);
  if (profErr) throw profErr;

  return buildDisplayNames(rows, (profiles ?? []) as ProfileNickRow[]);
}

/** 키오스크 체크인 줄용. 활성 회원 전체(명부 포함)와 앱 미가입 여부 */
export async function fetchClubDisplayPlaceholders(
  admin: SupabaseClient,
  clubId: string,
): Promise<Set<string>> {
  const { data: members, error: memErr } = await admin
    .from('club_members')
    .select('user_id')
    .eq('club_id', clubId)
    .eq('status', 'active');
  if (memErr) throw memErr;
  const ids = ((members ?? []) as { user_id: string }[]).map((r) => r.user_id);
  if (ids.length === 0) return new Set();
  const { data: profiles, error: profErr } = await admin
    .from('profiles')
    .select('id, is_placeholder')
    .in('id', ids);
  if (profErr) throw profErr;
  const out = new Set<string>();
  for (const p of (profiles ?? []) as ProfileNickRow[]) {
    if (p.is_placeholder) out.add(p.id);
  }
  return out;
}

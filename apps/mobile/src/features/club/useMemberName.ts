import { useClubStore } from './clubStore';

/** 클럽 내 표시 이름 우선, 없으면 닉네임 */
export function useMemberName(input: {
  userId: string;
  displayName?: string | null;
  nickname?: string | null;
}): string {
  const { clubs, activeClubId } = useClubStore();
  const self = clubs.find((c) => c.id === activeClubId);
  if (input.displayName?.trim()) return input.displayName.trim();
  // 목록 API가 name으로 이미 coalesce 하므로 fallback
  if (input.nickname?.trim()) return input.nickname.trim();
  if (self && input.userId) return self.name;
  return '회원';
}

export async function setDisplayName(clubId: string, userId: string, displayName: string) {
  const { getSupabase } = await import('../../lib/supabase/client');
  const supabase = getSupabase();
  const { error } = await supabase.rpc('set_display_name', {
    p_club_id: clubId,
    p_user_id: userId,
    p_display_name: displayName,
  });
  if (error) throw error;
}

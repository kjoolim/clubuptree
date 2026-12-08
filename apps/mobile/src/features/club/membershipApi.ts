import { getSupabase } from '../../lib/supabase/client';

export async function leaveClub(clubId: string) {
  const { error } = await getSupabase().rpc('leave_club', { p_club_id: clubId });
  if (error) throw error;
}

export async function removeMember(
  clubId: string,
  userId: string,
  reason: string,
  blockRejoin: boolean,
) {
  const { error } = await getSupabase().rpc('remove_member', {
    p_club_id: clubId,
    p_user_id: userId,
    p_reason: reason,
    p_block_rejoin: blockRejoin,
  });
  if (error) throw error;
}

export async function unblockMember(clubId: string, userId: string) {
  const { error } = await getSupabase().rpc('unblock_member', {
    p_club_id: clubId,
    p_user_id: userId,
  });
  if (error) throw error;
}

export async function transferOwnership(clubId: string, newOwnerId: string) {
  const { error } = await getSupabase().rpc('transfer_ownership', {
    p_club_id: clubId,
    p_new_owner: newOwnerId,
  });
  if (error) throw error;
}

import { z } from 'zod';

import { getSupabase } from '../../lib/supabase/client';

const resultSchema = z.object({
  club_id: z.string().uuid(),
  status: z.enum(['active', 'pending']),
  restored: z.boolean(),
});

export async function acceptInvite(input: {
  code: string;
  displayName?: string | null;
  bylawVersionId?: string | null;
}) {
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc('accept_invite', {
    p_code: input.code,
    p_display_name: input.displayName ?? null,
    p_bylaw_version_id: input.bylawVersionId ?? null,
  });
  if (error) throw error;
  return resultSchema.parse(data);
}

export async function approveMember(clubId: string, userId: string) {
  const supabase = getSupabase();
  const { error } = await supabase.rpc('approve_member', {
    p_club_id: clubId,
    p_user_id: userId,
  });
  if (error) throw error;
}

export async function rejectMember(clubId: string, userId: string) {
  const supabase = getSupabase();
  const { error } = await supabase.rpc('reject_member', {
    p_club_id: clubId,
    p_user_id: userId,
  });
  if (error) throw error;
}

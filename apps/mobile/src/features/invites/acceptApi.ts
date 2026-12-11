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

/** @deprecated T-014a — `membersApi`의 approveMember/rejectMember를 쓴다 */
export { approveMember, rejectMember } from '../club/membersApi';

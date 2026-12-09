import { z } from 'zod';

import { getSupabase } from '../../lib/supabase/client';

const confirmResult = z.object({
  attended: z.number(),
  no_shows: z.number(),
});

const qrResult = z.object({
  token: z.string(),
  expires_at: z.string(),
});

const checkInResult = z.object({
  ok: z.boolean(),
});

export async function confirmAttendance(eventId: string, userIds: string[]) {
  const { data, error } = await getSupabase().rpc('confirm_attendance', {
    p_event_id: eventId,
    p_user_ids: userIds,
  });
  if (error) throw error;
  return confirmResult.parse(data);
}

export async function issueAttendanceQr(eventId: string) {
  const { data, error } = await getSupabase().rpc('issue_attendance_qr', {
    p_event_id: eventId,
  });
  if (error) throw error;
  return qrResult.parse(data);
}

export async function checkInQr(token: string) {
  const { data, error } = await getSupabase().rpc('check_in_qr', {
    p_token: token,
  });
  if (error) throw error;
  return checkInResult.parse(data);
}

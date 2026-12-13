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

/** SCR-404 출석 후보 (FR-A21): 활성 회원 전체, 참석 응답자 먼저 */
const candidateSchema = z.object({
  user_id: z.string().uuid(),
  name: z.string(),
  is_placeholder: z.boolean(),
  rsvp_going: z.boolean(),
  already_attended: z.boolean(),
});

export type AttendanceCandidate = z.infer<typeof candidateSchema>;

export async function listAttendanceCandidates(eventId: string) {
  const { data, error } = await getSupabase().rpc('list_attendance_candidates', {
    p_event_id: eventId,
  });
  if (error) throw error;
  return z.array(candidateSchema).parse(data ?? []);
}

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

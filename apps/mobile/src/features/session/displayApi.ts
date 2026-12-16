import { z } from 'zod';

import { getSupabase } from '../../lib/supabase/client';

const scoreSchema = z.object({ t1: z.number(), t2: z.number() });

const courtGameSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(['called', 'playing']),
  team1: z.array(z.string()),
  team2: z.array(z.string()),
  team1_ids: z.array(z.string().uuid()).default([]),
  team2_ids: z.array(z.string().uuid()).default([]),
  scores: z.array(scoreSchema).default([]),
  called_at: z.string().nullable(),
  started_at: z.string().nullable(),
});

const courtSchema = z.object({
  no: z.number().int(),
  label: z.string(),
  blocked: z.boolean().optional().default(false),
  game: courtGameSchema.nullable(),
});

const displaySnapshotSchema = z.object({
  session_id: z.string().uuid(),
  club_name: z.string(),
  event_title: z.string(),
  format_label: z.string(),
  checked_in: z.number().int(),
  resting: z.number().int().optional().default(0),
  kiosk_enabled: z.boolean(),
  overtime_min: z.number().int().positive(),
  check_in_path: z.string(),
  courts: z.array(courtSchema),
  next: z.array(
    z.object({
      rank: z.number().int(),
      game_id: z.string().uuid(),
      label: z.string(),
    }),
  ),
  solo_waiting: z.number().int(),
  check_in_list: z
    .array(
      z.object({
        user_id: z.string().uuid(),
        name: z.string(),
        is_placeholder: z.boolean().optional().default(false),
      }),
    )
    .default([]),
});

export type DisplaySnapshot = z.infer<typeof displaySnapshotSchema>;

/** Edge session-display — 로그인 없이 display_token으로 스냅샷 (FR-I11, SCR-613) */
export async function fetchDisplaySnapshot(token: string): Promise<DisplaySnapshot> {
  const { data, error } = await getSupabase().functions.invoke('session-display', {
    body: { token },
  });
  if (error) {
    const err = new Error(error.message);
    // supabase-js는 FunctionsHttpError에 context를 붙이기도 함
    const status =
      typeof (error as { context?: { status?: number } }).context?.status === 'number'
        ? (error as { context: { status: number } }).context.status
        : undefined;
    if (status === 410 || /410|GONE/i.test(error.message)) {
      err.name = 'GONE';
    }
    throw err;
  }
  if (data && typeof data === 'object' && 'error' in data) {
    const code = (data as { error?: { code?: string } }).error?.code;
    const err = new Error(code ?? 'SERVER_ERROR');
    if (code === 'GONE') err.name = 'GONE';
    throw err;
  }
  return displaySnapshotSchema.parse(data);
}

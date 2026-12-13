import { z } from 'zod';

/** T-134 오프라인 아웃박스 — T-021c 패턴 */
export const OUTBOX_SESSION_UPDATE_SCORE = 'session.update_score';
export const OUTBOX_SESSION_COURT_FINISH = 'session.court_finish';
export const OUTBOX_SESSION_COURT_START = 'session.court_start';

const formatSchema = z.object({
  id: z.string(),
  label: z.string(),
  points: z.number().int(),
  games_to_win: z.number().int(),
  deuce_cap: z.number().int().nullable().optional(),
});

const scoreSchema = z.object({
  t1: z.number().int(),
  t2: z.number().int(),
});

export const updateScorePayloadSchema = z.object({
  game_id: z.string().uuid(),
  session_id: z.string().uuid(),
  scores: z.array(scoreSchema),
  format: formatSchema.nullable().optional(),
});

export const courtFinishPayloadSchema = z.object({
  game_id: z.string().uuid(),
  session_id: z.string().uuid(),
  scores: z.array(scoreSchema),
});

export const courtStartPayloadSchema = z.object({
  game_id: z.string().uuid(),
  session_id: z.string().uuid(),
  format: formatSchema.nullable().optional(),
});

export type UpdateScorePayload = z.infer<typeof updateScorePayloadSchema>;
export type CourtFinishPayload = z.infer<typeof courtFinishPayloadSchema>;
export type CourtStartPayload = z.infer<typeof courtStartPayloadSchema>;

import { z } from 'zod';

/** 아웃박스: 홀별 스코어 자동 저장 (CLU-180) */
export const OUTBOX_EDIT_GOLF_SCORES = 'match.edit_golf_scores';

export const editGolfScoresPayloadSchema = z.object({
  match_id: z.string().uuid(),
  scores: z
    .array(
      z.object({
        user_id: z.string().uuid(),
        gross: z.number().int(),
        hole_scores: z.array(z.number().int()),
        mulligans_used: z.number().int().optional(),
      }),
    )
    .min(1),
  reason: z.string().nullable().optional(),
});

export type EditGolfScoresPayload = z.infer<typeof editGolfScoresPayloadSchema>;

import { z } from 'zod';

/** 아웃박스 type — 선입금 송금했어요 (CLU-186 정산 보완 PR2) */
export const OUTBOX_CLAIM_PREPAID = 'settlement.claim_prepaid';

export const claimPrepaidPayloadSchema = z.object({
  event_id: z.string().uuid(),
  idempotency_key: z.string().uuid(),
});

export type ClaimPrepaidPayload = z.infer<typeof claimPrepaidPayloadSchema>;

export const PERMANENT_CLAIM_PREPAID_ERRORS = [
  'VALIDATION_FAILED',
  'FORBIDDEN',
  'UNAUTHORIZED',
  'NOT_AUTHENTICATED',
  'NOT_FOUND',
  'INVALID_STATE',
] as const;

import { z } from 'zod';

/** 아웃박스 type — 송금했어요 (CLU-186 PR4) */
export const OUTBOX_CLAIM_SETTLEMENT = 'settlement.claim_payment';

export const claimPaymentPayloadSchema = z.object({
  item_id: z.string().uuid(),
  idempotency_key: z.string().uuid(),
});

export type ClaimPaymentPayload = z.infer<typeof claimPaymentPayloadSchema>;

export const PERMANENT_CLAIM_ERRORS = [
  'VALIDATION_FAILED',
  'FORBIDDEN',
  'UNAUTHORIZED',
  'NOT_AUTHENTICATED',
  'NOT_FOUND',
  'INVALID_STATE',
] as const;

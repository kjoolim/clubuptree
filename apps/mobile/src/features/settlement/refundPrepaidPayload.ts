import { z } from 'zod';

/** 아웃박스 type — 선입금 환급 완료 (CLU-186 0112) */
export const OUTBOX_REFUND_PREPAID = 'settlement.refund_prepaid';

export const refundPrepaidPayloadSchema = z.object({
  event_id: z.string().uuid(),
  user_id: z.string().uuid(),
  amount: z.number().int().positive(),
  method: z.enum(['transfer', 'cash']),
  idempotency_key: z.string().uuid(),
});

export type RefundPrepaidPayload = z.infer<typeof refundPrepaidPayloadSchema>;

export const PERMANENT_REFUND_PREPAID_ERRORS = [
  'VALIDATION_FAILED',
  'FORBIDDEN',
  'UNAUTHORIZED',
  'NOT_AUTHENTICATED',
  'NOT_FOUND',
  'INVALID_STATE',
] as const;

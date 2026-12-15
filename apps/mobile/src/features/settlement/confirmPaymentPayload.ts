import { z } from 'zod';

/** 아웃박스 type — 수금자 입금 확인 (CLU-186 PR4) */
export const OUTBOX_CONFIRM_SETTLEMENT_PAYMENT = 'settlement.confirm_payment';

export const confirmPaymentPayloadSchema = z.object({
  item_id: z.string().uuid(),
  user_id: z.string().uuid(),
  idempotency_key: z.string().uuid(),
});

export type ConfirmPaymentPayload = z.infer<typeof confirmPaymentPayloadSchema>;

export const PERMANENT_CONFIRM_PAYMENT_ERRORS = [
  'VALIDATION_FAILED',
  'FORBIDDEN',
  'UNAUTHORIZED',
  'NOT_AUTHENTICATED',
  'NOT_FOUND',
  'INVALID_STATE',
] as const;

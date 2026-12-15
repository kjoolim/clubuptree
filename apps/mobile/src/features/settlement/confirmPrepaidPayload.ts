import { z } from 'zod';

/** 아웃박스 type — 선입금 입금 확인 (CLU-186 정산 보완 PR2) */
export const OUTBOX_CONFIRM_PREPAID = 'settlement.confirm_prepaid';

export const confirmPrepaidPayloadSchema = z.object({
  event_id: z.string().uuid(),
  user_id: z.string().uuid(),
  idempotency_key: z.string().uuid(),
});

export type ConfirmPrepaidPayload = z.infer<typeof confirmPrepaidPayloadSchema>;

export const PERMANENT_CONFIRM_PREPAID_ERRORS = [
  'VALIDATION_FAILED',
  'FORBIDDEN',
  'UNAUTHORIZED',
  'NOT_AUTHENTICATED',
  'NOT_FOUND',
  'INVALID_STATE',
] as const;

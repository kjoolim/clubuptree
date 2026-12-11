import { z } from 'zod';

/** 아웃박스 type 문자열 (T-021c). appOutbox와 enqueue가 같이 쓴다 */
export const OUTBOX_RSVP = 'event.rsvp';

/** 아웃박스 payload · RPC `rsvp` 인자 (T-021c, FR-A05, 05_API §3) */
export const rsvpPayloadSchema = z.object({
  event_id: z.string().uuid(),
  status: z.enum(['going', 'not_going', 'maybe']),
  idempotency_key: z.string().uuid(),
});

export type RsvpPayload = z.infer<typeof rsvpPayloadSchema>;

/** 다시 보내도 결과가 같은 서버 거절 (05_API 1.3). 이 코드면 아웃박스에서 재시도하지 않는다 */
export const PERMANENT_RSVP_ERRORS = [
  'VALIDATION_FAILED',
  'FORBIDDEN',
  'UNAUTHORIZED',
  'NOT_AUTHENTICATED',
  'NOT_FOUND',
  'RSVP_CLOSED',
] as const;

import { z } from 'zod';

/** 아웃박스 type — 본인 항목 응답 (CLU-186 PR2) */
export const OUTBOX_ITEM_RSVP = 'event.item_rsvp';

export const itemRsvpPayloadSchema = z.object({
  item_id: z.string().uuid(),
  attending: z.boolean(),
  guest_count: z.number().int().min(0).max(20),
  guest_names: z.array(z.string()).default([]),
  idempotency_key: z.string().uuid(),
});

export type ItemRsvpPayload = z.infer<typeof itemRsvpPayloadSchema>;

export const PERMANENT_ITEM_RSVP_ERRORS = [
  'VALIDATION_FAILED',
  'FORBIDDEN',
  'UNAUTHORIZED',
  'NOT_AUTHENTICATED',
  'NOT_FOUND',
  'INVALID_STATE',
] as const;

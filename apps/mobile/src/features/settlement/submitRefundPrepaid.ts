import type { EnqueueInput } from '../../lib/outbox';
import { newUuid } from '../../lib/uuid';
import { setPrepaidRefundStatus, type PaymentMethod } from './api';
import {
  OUTBOX_REFUND_PREPAID,
  PERMANENT_REFUND_PREPAID_ERRORS,
  refundPrepaidPayloadSchema,
  type RefundPrepaidPayload,
} from './refundPrepaidPayload';

export type SubmitRefundPrepaidOutcome =
  | { outcome: 'sent' }
  | { outcome: 'queued' }
  | { outcome: 'rejected' };

type Deps = {
  eventId: string;
  userId: string;
  amount: number;
  method: PaymentMethod;
  isOnline: boolean;
  enqueue: (input: EnqueueInput) => Promise<unknown>;
  remove: (id: string) => Promise<void>;
  key?: string;
};

/** 선입금 환급 완료 — 아웃박스 (CLU-186 0112) */
export async function submitRefundPrepaidViaOutbox(
  deps: Deps,
): Promise<SubmitRefundPrepaidOutcome> {
  const key = deps.key ?? newUuid();
  const payload = refundPrepaidPayloadSchema.parse({
    event_id: deps.eventId,
    user_id: deps.userId,
    amount: deps.amount,
    method: deps.method,
    idempotency_key: key,
  } satisfies RefundPrepaidPayload);
  await deps.enqueue({
    id: key,
    idempotencyKey: key,
    type: OUTBOX_REFUND_PREPAID,
    payload,
  });
  if (!deps.isOnline) return { outcome: 'queued' };

  try {
    await setPrepaidRefundStatus(
      payload.event_id,
      payload.user_id,
      'refunded',
      payload.amount,
      payload.method,
    );
    await deps.remove(key);
    return { outcome: 'sent' };
  } catch (error) {
    const name = error instanceof Error ? error.name : '';
    const message = error instanceof Error ? error.message : String(error);
    if (
      (PERMANENT_REFUND_PREPAID_ERRORS as readonly string[]).includes(name) ||
      (PERMANENT_REFUND_PREPAID_ERRORS as readonly string[]).some((c) => message.includes(c))
    ) {
      await deps.remove(key);
      return { outcome: 'rejected' };
    }
    return { outcome: 'queued' };
  }
}

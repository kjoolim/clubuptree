import type { EnqueueInput } from '../../lib/outbox';
import { newUuid } from '../../lib/uuid';
import { confirmSettlementPayment } from './api';
import {
  OUTBOX_CONFIRM_SETTLEMENT_PAYMENT,
  PERMANENT_CONFIRM_PAYMENT_ERRORS,
  confirmPaymentPayloadSchema,
  type ConfirmPaymentPayload,
} from './confirmPaymentPayload';

export type SubmitConfirmPaymentOutcome =
  | { outcome: 'sent' }
  | { outcome: 'queued' }
  | { outcome: 'rejected' };

type Deps = {
  itemId: string;
  userId: string;
  isOnline: boolean;
  enqueue: (input: EnqueueInput) => Promise<unknown>;
  remove: (id: string) => Promise<void>;
  key?: string;
};

/** 입금 확인 — 아웃박스 + 온라인 즉시 전송 (CLU-186 PR4) */
export async function submitConfirmPaymentViaOutbox(
  deps: Deps,
): Promise<SubmitConfirmPaymentOutcome> {
  const key = deps.key ?? newUuid();
  const payload = confirmPaymentPayloadSchema.parse({
    item_id: deps.itemId,
    user_id: deps.userId,
    idempotency_key: key,
  } satisfies ConfirmPaymentPayload);
  await deps.enqueue({
    id: key,
    idempotencyKey: key,
    type: OUTBOX_CONFIRM_SETTLEMENT_PAYMENT,
    payload,
  });
  if (!deps.isOnline) return { outcome: 'queued' };

  try {
    await confirmSettlementPayment(payload.item_id, payload.user_id);
    await deps.remove(key);
    return { outcome: 'sent' };
  } catch (error) {
    const name = error instanceof Error ? error.name : '';
    const message = error instanceof Error ? error.message : String(error);
    if (
      (PERMANENT_CONFIRM_PAYMENT_ERRORS as readonly string[]).includes(name) ||
      (PERMANENT_CONFIRM_PAYMENT_ERRORS as readonly string[]).some((c) => message.includes(c))
    ) {
      await deps.remove(key);
      return { outcome: 'rejected' };
    }
    return { outcome: 'queued' };
  }
}

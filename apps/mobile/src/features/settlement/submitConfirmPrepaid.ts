import type { EnqueueInput } from '../../lib/outbox';
import { newUuid } from '../../lib/uuid';
import { confirmPrepaidPayment } from './api';
import {
  OUTBOX_CONFIRM_PREPAID,
  PERMANENT_CONFIRM_PREPAID_ERRORS,
  confirmPrepaidPayloadSchema,
  type ConfirmPrepaidPayload,
} from './confirmPrepaidPayload';

export type SubmitConfirmPrepaidOutcome =
  | { outcome: 'sent' }
  | { outcome: 'queued' }
  | { outcome: 'rejected' };

type Deps = {
  eventId: string;
  userId: string;
  isOnline: boolean;
  enqueue: (input: EnqueueInput) => Promise<unknown>;
  remove: (id: string) => Promise<void>;
  key?: string;
};

/** 선입금 입금 확인 — 아웃박스 (CLU-186 PR2) */
export async function submitConfirmPrepaidViaOutbox(
  deps: Deps,
): Promise<SubmitConfirmPrepaidOutcome> {
  const key = deps.key ?? newUuid();
  const payload = confirmPrepaidPayloadSchema.parse({
    event_id: deps.eventId,
    user_id: deps.userId,
    idempotency_key: key,
  } satisfies ConfirmPrepaidPayload);
  await deps.enqueue({
    id: key,
    idempotencyKey: key,
    type: OUTBOX_CONFIRM_PREPAID,
    payload,
  });
  if (!deps.isOnline) return { outcome: 'queued' };

  try {
    await confirmPrepaidPayment(payload.event_id, payload.user_id);
    await deps.remove(key);
    return { outcome: 'sent' };
  } catch (error) {
    const name = error instanceof Error ? error.name : '';
    const message = error instanceof Error ? error.message : String(error);
    if (
      (PERMANENT_CONFIRM_PREPAID_ERRORS as readonly string[]).includes(name) ||
      (PERMANENT_CONFIRM_PREPAID_ERRORS as readonly string[]).some((c) => message.includes(c))
    ) {
      await deps.remove(key);
      return { outcome: 'rejected' };
    }
    return { outcome: 'queued' };
  }
}

import type { EnqueueInput } from '../../lib/outbox';
import { newUuid } from '../../lib/uuid';
import { claimPrepaidPayment } from './api';
import {
  OUTBOX_CLAIM_PREPAID,
  PERMANENT_CLAIM_PREPAID_ERRORS,
  claimPrepaidPayloadSchema,
  type ClaimPrepaidPayload,
} from './claimPrepaidPayload';

export type SubmitClaimPrepaidOutcome =
  | { outcome: 'sent' }
  | { outcome: 'queued' }
  | { outcome: 'rejected' };

type Deps = {
  eventId: string;
  isOnline: boolean;
  enqueue: (input: EnqueueInput) => Promise<unknown>;
  remove: (id: string) => Promise<void>;
  key?: string;
};

/** 선입금 송금했어요 — 아웃박스 (CLU-186 PR2) */
export async function submitClaimPrepaidViaOutbox(
  deps: Deps,
): Promise<SubmitClaimPrepaidOutcome> {
  const key = deps.key ?? newUuid();
  const payload = claimPrepaidPayloadSchema.parse({
    event_id: deps.eventId,
    idempotency_key: key,
  } satisfies ClaimPrepaidPayload);
  await deps.enqueue({
    id: key,
    idempotencyKey: key,
    type: OUTBOX_CLAIM_PREPAID,
    payload,
  });
  if (!deps.isOnline) return { outcome: 'queued' };

  try {
    await claimPrepaidPayment(payload.event_id);
    await deps.remove(key);
    return { outcome: 'sent' };
  } catch (error) {
    const name = error instanceof Error ? error.name : '';
    const message = error instanceof Error ? error.message : String(error);
    if (
      (PERMANENT_CLAIM_PREPAID_ERRORS as readonly string[]).includes(name) ||
      (PERMANENT_CLAIM_PREPAID_ERRORS as readonly string[]).some((c) => message.includes(c))
    ) {
      await deps.remove(key);
      return { outcome: 'rejected' };
    }
    return { outcome: 'queued' };
  }
}

import type { EnqueueInput } from '../../lib/outbox';
import { newUuid } from '../../lib/uuid';
import { claimSettlementPayment } from './api';
import {
  OUTBOX_CLAIM_SETTLEMENT,
  PERMANENT_CLAIM_ERRORS,
  claimPaymentPayloadSchema,
  type ClaimPaymentPayload,
} from './claimPaymentPayload';

export type SubmitClaimOutcome =
  | { outcome: 'sent' }
  | { outcome: 'queued' }
  | { outcome: 'rejected' };

type Deps = {
  itemId: string;
  isOnline: boolean;
  enqueue: (input: EnqueueInput) => Promise<unknown>;
  remove: (id: string) => Promise<void>;
  key?: string;
};

/** 송금했어요 — 아웃박스 + 온라인 즉시 전송 (CLU-186 PR4) */
export async function submitClaimPaymentViaOutbox(deps: Deps): Promise<SubmitClaimOutcome> {
  const key = deps.key ?? newUuid();
  const payload = claimPaymentPayloadSchema.parse({
    item_id: deps.itemId,
    idempotency_key: key,
  } satisfies ClaimPaymentPayload);
  await deps.enqueue({
    id: key,
    idempotencyKey: key,
    type: OUTBOX_CLAIM_SETTLEMENT,
    payload,
  });
  if (!deps.isOnline) return { outcome: 'queued' };

  try {
    await claimSettlementPayment(payload.item_id);
    await deps.remove(key);
    return { outcome: 'sent' };
  } catch (error) {
    const name = error instanceof Error ? error.name : '';
    const message = error instanceof Error ? error.message : String(error);
    if (
      (PERMANENT_CLAIM_ERRORS as readonly string[]).includes(name) ||
      (PERMANENT_CLAIM_ERRORS as readonly string[]).some((c) => message.includes(c))
    ) {
      await deps.remove(key);
      return { outcome: 'rejected' };
    }
    return { outcome: 'queued' };
  }
}

import type { EnqueueInput } from '../../lib/outbox';
import { newUuid } from '../../lib/uuid';
import { rsvpEvent, type RsvpResult } from './rsvpApi';
import {
  OUTBOX_RSVP,
  PERMANENT_RSVP_ERRORS,
  rsvpPayloadSchema,
  type RsvpPayload,
} from './rsvpPayload';

export type SubmitRsvpOutcome =
  | { outcome: 'sent'; result: RsvpResult }
  | { outcome: 'queued' }
  | { outcome: 'rejected' };

type Deps = {
  eventId: string;
  status: RsvpPayload['status'];
  isOnline: boolean;
  enqueue: (input: EnqueueInput) => Promise<unknown>;
  remove: (id: string) => Promise<void>;
  /** 테스트에서 멱등키를 고정할 때 */
  key?: string;
};

/**
 * 참석 응답을 아웃박스에 넣고, 온라인이면 바로 보낸다 (T-021c, FR-A05, 05_API §3).
 * 오프라인·일시 실패는 queued(재시도), 서버 거절은 rejected(항목 삭제).
 */
export async function submitRsvpViaOutbox(deps: Deps): Promise<SubmitRsvpOutcome> {
  const key = deps.key ?? newUuid();
  const payload = rsvpPayloadSchema.parse({
    event_id: deps.eventId,
    status: deps.status,
    idempotency_key: key,
  });
  await deps.enqueue({
    id: key,
    idempotencyKey: key,
    type: OUTBOX_RSVP,
    payload,
  });
  if (!deps.isOnline) return { outcome: 'queued' };

  try {
    const result = await rsvpEvent(payload.event_id, payload.status, payload.idempotency_key);
    await deps.remove(key);
    return { outcome: 'sent', result };
  } catch (error) {
    const name = error instanceof Error ? error.name : '';
    if ((PERMANENT_RSVP_ERRORS as readonly string[]).includes(name)) {
      await deps.remove(key);
      return { outcome: 'rejected' };
    }
    return { outcome: 'queued' };
  }
}

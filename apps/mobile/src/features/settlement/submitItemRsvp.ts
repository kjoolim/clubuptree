import type { EnqueueInput } from '../../lib/outbox';
import { newUuid } from '../../lib/uuid';
import { setEventItemRsvp } from './api';
import {
  OUTBOX_ITEM_RSVP,
  PERMANENT_ITEM_RSVP_ERRORS,
  itemRsvpPayloadSchema,
  type ItemRsvpPayload,
} from './itemRsvpPayload';

export type SubmitItemRsvpOutcome =
  | { outcome: 'sent' }
  | { outcome: 'queued' }
  | { outcome: 'rejected' };

type Deps = {
  itemId: string;
  attending: boolean;
  guestCount?: number;
  guestNames?: string[];
  isOnline: boolean;
  enqueue: (input: EnqueueInput) => Promise<unknown>;
  remove: (id: string) => Promise<void>;
  key?: string;
};

/** 항목 참석 응답을 아웃박스에 넣고, 온라인이면 바로 보낸다 (CLU-186, RSVP outbox와 동일) */
export async function submitItemRsvpViaOutbox(deps: Deps): Promise<SubmitItemRsvpOutcome> {
  const key = deps.key ?? newUuid();
  const payload = itemRsvpPayloadSchema.parse({
    item_id: deps.itemId,
    attending: deps.attending,
    guest_count: deps.guestCount ?? 0,
    guest_names: deps.guestNames ?? [],
    idempotency_key: key,
  } satisfies ItemRsvpPayload);
  await deps.enqueue({
    id: key,
    idempotencyKey: key,
    type: OUTBOX_ITEM_RSVP,
    payload,
  });
  if (!deps.isOnline) return { outcome: 'queued' };

  try {
    await setEventItemRsvp(
      payload.item_id,
      payload.attending,
      payload.guest_count,
      payload.guest_names,
    );
    await deps.remove(key);
    return { outcome: 'sent' };
  } catch (error) {
    const name = error instanceof Error ? error.name : '';
    if ((PERMANENT_ITEM_RSVP_ERRORS as readonly string[]).includes(name)) {
      await deps.remove(key);
      return { outcome: 'rejected' };
    }
    return { outcome: 'queued' };
  }
}

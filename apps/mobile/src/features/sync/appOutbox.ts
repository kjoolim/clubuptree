import { useEffect, useRef } from 'react';

import { useOutbox, type OutboxItem } from '../../lib/outbox';
import { useOnline } from '../../lib/platform';
import { rsvpEvent } from '../events/rsvpApi';
import { OUTBOX_RSVP, rsvpPayloadSchema } from '../events/rsvpPayload';
import { jokguMatchPayloadSchema, submitJokguMatch } from '../matches/api';

export const OUTBOX_JOKGU_MATCH = 'match.jokgu.submit';
export { OUTBOX_RSVP };

/** 앱 전체가 한 아웃박스를 쓴다. 오프라인에서 만든 쓰기는 여기서 종류별 API로 보낸다 */
export async function appOutboxTransport(item: OutboxItem): Promise<void> {
  switch (item.type) {
    case OUTBOX_JOKGU_MATCH:
      await submitJokguMatch(jokguMatchPayloadSchema.parse(item.payload));
      return;
    case OUTBOX_RSVP: {
      const payload = rsvpPayloadSchema.parse(item.payload);
      await rsvpEvent(payload.event_id, payload.status, payload.idempotency_key);
      return;
    }
    default:
      throw new Error('UNKNOWN_OUTBOX_TYPE');
  }
}

export function useAppOutbox() {
  return useOutbox(appOutboxTransport);
}

/** 다시 연결되면 쌓인 쓰기를 보낸다. 실패 개수는 온라인일 때만 알린다 */
export function useOutboxSync(): { isOnline: boolean; failedCount: number } {
  const { isOnline } = useOnline();
  const { flush, failedCount } = useAppOutbox();
  const wasOnline = useRef(isOnline);

  useEffect(() => {
    if (isOnline && !wasOnline.current) void flush();
    wasOnline.current = isOnline;
  }, [flush, isOnline]);

  useEffect(() => {
    void flush();
  }, [flush]);

  return { isOnline, failedCount: isOnline ? failedCount : 0 };
}

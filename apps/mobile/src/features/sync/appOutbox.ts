import { useEffect, useRef } from 'react';

import { useOutbox, type OutboxItem } from '../../lib/outbox';
import { useOnline } from '../../lib/platform';
import { rsvpEvent } from '../events/rsvpApi';
import { OUTBOX_RSVP, rsvpPayloadSchema } from '../events/rsvpPayload';
import {
  claimPrepaidPayment,
  claimSettlementPayment,
  confirmPrepaidPayment,
  confirmSettlementPayment,
  setEventItemRsvp,
  setPrepaidRefundStatus,
} from '../settlement/api';
import {
  OUTBOX_CLAIM_SETTLEMENT,
  claimPaymentPayloadSchema,
} from '../settlement/claimPaymentPayload';
import {
  OUTBOX_CLAIM_PREPAID,
  claimPrepaidPayloadSchema,
} from '../settlement/claimPrepaidPayload';
import {
  OUTBOX_CONFIRM_SETTLEMENT_PAYMENT,
  confirmPaymentPayloadSchema,
} from '../settlement/confirmPaymentPayload';
import {
  OUTBOX_CONFIRM_PREPAID,
  confirmPrepaidPayloadSchema,
} from '../settlement/confirmPrepaidPayload';
import {
  OUTBOX_ITEM_RSVP,
  itemRsvpPayloadSchema,
} from '../settlement/itemRsvpPayload';
import {
  OUTBOX_REFUND_PREPAID,
  refundPrepaidPayloadSchema,
} from '../settlement/refundPrepaidPayload';
import { editGolfScores, jokguMatchPayloadSchema, submitJokguMatch } from '../matches/api';
import {
  editGolfScoresPayloadSchema,
  OUTBOX_EDIT_GOLF_SCORES,
} from '../matches/golfHolePayload';
import {
  courtFinish,
  courtStart,
  updateScore,
} from '../session/api';
import {
  OUTBOX_SESSION_COURT_FINISH,
  OUTBOX_SESSION_COURT_START,
  OUTBOX_SESSION_UPDATE_SCORE,
  courtFinishPayloadSchema,
  courtStartPayloadSchema,
  updateScorePayloadSchema,
} from '../session/sessionPayload';

export const OUTBOX_JOKGU_MATCH = 'match.jokgu.submit';
export {
  OUTBOX_EDIT_GOLF_SCORES,
  OUTBOX_RSVP,
  OUTBOX_ITEM_RSVP,
  OUTBOX_CLAIM_SETTLEMENT,
  OUTBOX_CONFIRM_SETTLEMENT_PAYMENT,
  OUTBOX_CLAIM_PREPAID,
  OUTBOX_CONFIRM_PREPAID,
  OUTBOX_REFUND_PREPAID,
};
export {
  OUTBOX_SESSION_COURT_FINISH,
  OUTBOX_SESSION_COURT_START,
  OUTBOX_SESSION_UPDATE_SCORE,
};

/** 앱 전체가 한 아웃박스를 쓴다. 오프라인에서 만든 쓰기는 여기서 종류별 API로 보낸다 */
export async function appOutboxTransport(item: OutboxItem): Promise<void> {
  switch (item.type) {
    case OUTBOX_JOKGU_MATCH:
      await submitJokguMatch(jokguMatchPayloadSchema.parse(item.payload));
      return;
    case OUTBOX_EDIT_GOLF_SCORES: {
      const p = editGolfScoresPayloadSchema.parse(item.payload);
      await editGolfScores(p.match_id, p.scores, p.reason ?? null);
      return;
    }
    case OUTBOX_RSVP: {
      const payload = rsvpPayloadSchema.parse(item.payload);
      await rsvpEvent(payload.event_id, payload.status, payload.idempotency_key);
      return;
    }
    case OUTBOX_ITEM_RSVP: {
      const payload = itemRsvpPayloadSchema.parse(item.payload);
      await setEventItemRsvp(
        payload.item_id,
        payload.attending,
        payload.guest_count,
        payload.guest_names,
      );
      return;
    }
    case OUTBOX_CLAIM_SETTLEMENT: {
      const payload = claimPaymentPayloadSchema.parse(item.payload);
      await claimSettlementPayment(payload.item_id);
      return;
    }
    case OUTBOX_CONFIRM_SETTLEMENT_PAYMENT: {
      const payload = confirmPaymentPayloadSchema.parse(item.payload);
      await confirmSettlementPayment(payload.item_id, payload.user_id);
      return;
    }
    case OUTBOX_CLAIM_PREPAID: {
      const payload = claimPrepaidPayloadSchema.parse(item.payload);
      await claimPrepaidPayment(payload.event_id);
      return;
    }
    case OUTBOX_CONFIRM_PREPAID: {
      const payload = confirmPrepaidPayloadSchema.parse(item.payload);
      await confirmPrepaidPayment(payload.event_id, payload.user_id);
      return;
    }
    case OUTBOX_REFUND_PREPAID: {
      const payload = refundPrepaidPayloadSchema.parse(item.payload);
      await setPrepaidRefundStatus(
        payload.event_id,
        payload.user_id,
        'refunded',
        payload.amount,
        payload.method,
      );
      return;
    }
    case OUTBOX_SESSION_UPDATE_SCORE: {
      const p = updateScorePayloadSchema.parse(item.payload);
      await updateScore(p.game_id, p.scores, p.format ?? null);
      return;
    }
    case OUTBOX_SESSION_COURT_FINISH: {
      const p = courtFinishPayloadSchema.parse(item.payload);
      await courtFinish(p.game_id, p.session_id, p.scores);
      return;
    }
    case OUTBOX_SESSION_COURT_START: {
      const p = courtStartPayloadSchema.parse(item.payload);
      await courtStart(p.game_id, p.format ?? null);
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

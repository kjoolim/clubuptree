import { shouldDeletePushToken } from './group.ts';

export const MAX_PUSH_RETRIES = 3;

export type TokenAttemptOutcome =
  | { kind: 'sent'; status: number }
  | { kind: 'delete_token'; status: number }
  | { kind: 'retry'; status: number };

/** HTTP 상태 → 토큰 단위 결과 */
export function classifyTokenStatus(status: number): TokenAttemptOutcome {
  if (status >= 200 && status < 300) {
    return { kind: 'sent', status };
  }
  if (shouldDeletePushToken(status)) {
    return { kind: 'delete_token', status };
  }
  return { kind: 'retry', status };
}

export type NotificationPushDecision =
  | { action: 'mark_sent' }
  | { action: 'increment_retry' }
  | { action: 'mark_failed' };

/**
 * 그룹 단위: 한 토큰이라도 2xx면 발송 성공.
 * 토큰 없음 → 인박스만 남기므로 mark_sent.
 * 그 외 → retry_count 증가, 한도 도달 시 failed.
 */
export function decideNotificationPush(input: {
  tokenCount: number;
  anySent: boolean;
  currentRetryCount: number;
}): NotificationPushDecision {
  if (input.tokenCount === 0 || input.anySent) {
    return { action: 'mark_sent' };
  }
  const next = input.currentRetryCount + 1;
  if (next >= MAX_PUSH_RETRIES) {
    return { action: 'mark_failed' };
  }
  return { action: 'increment_retry' };
}

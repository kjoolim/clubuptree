import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { classifyTokenStatus, decideNotificationPush, MAX_PUSH_RETRIES } from './result.ts';

Deno.test('classifyTokenStatus: 2xx sent, 404/410 delete, else retry', () => {
  assertEquals(classifyTokenStatus(201).kind, 'sent');
  assertEquals(classifyTokenStatus(200).kind, 'sent');
  assertEquals(classifyTokenStatus(404).kind, 'delete_token');
  assertEquals(classifyTokenStatus(410).kind, 'delete_token');
  assertEquals(classifyTokenStatus(500).kind, 'retry');
  assertEquals(classifyTokenStatus(429).kind, 'retry');
});

Deno.test('decideNotificationPush: 2xx 또는 토큰 없음 → mark_sent', () => {
  assertEquals(
    decideNotificationPush({ tokenCount: 0, anySent: false, currentRetryCount: 0 }).action,
    'mark_sent',
  );
  assertEquals(
    decideNotificationPush({ tokenCount: 2, anySent: true, currentRetryCount: 2 }).action,
    'mark_sent',
  );
});

Deno.test('decideNotificationPush: 실패 시 재시도 후 한도에서 failed', () => {
  assertEquals(
    decideNotificationPush({ tokenCount: 1, anySent: false, currentRetryCount: 0 }).action,
    'increment_retry',
  );
  assertEquals(
    decideNotificationPush({
      tokenCount: 1,
      anySent: false,
      currentRetryCount: MAX_PUSH_RETRIES - 1,
    }).action,
    'mark_failed',
  );
});

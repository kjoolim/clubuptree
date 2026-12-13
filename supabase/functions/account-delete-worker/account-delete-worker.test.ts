import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';

import { checkWorkerAuth } from './auth.ts';
import { createHandler, type DueRow } from './handler.ts';

function setup(opts: {
  due?: DueRow[];
  finalizeError?: Error;
  deleteError?: Error;
  listError?: Error;
} = {}) {
  const finalized: string[] = [];
  const deleted: string[] = [];
  const completed: { userId: string; error: string | null }[] = [];
  const handler = createHandler({
    nowIso: '2026-06-09T00:00:00.000Z',
    listDue: () => {
      if (opts.listError) return Promise.reject(opts.listError);
      return Promise.resolve(opts.due ?? []);
    },
    finalize: (userId) => {
      if (opts.finalizeError) return Promise.reject(opts.finalizeError);
      finalized.push(userId);
      return Promise.resolve();
    },
    deleteAuthUser: (userId) => {
      if (opts.deleteError) return Promise.reject(opts.deleteError);
      deleted.push(userId);
      return Promise.resolve();
    },
    markCompleted: (userId, _now, error) => {
      completed.push({ userId, error });
      return Promise.resolve();
    },
  });
  return { handler, finalized, deleted, completed };
}

function post(auth = 'Bearer secret'): Request {
  return new Request('http://localhost/account-delete-worker', {
    method: 'POST',
    headers: { Authorization: auth },
  });
}

Deno.test('유예 지난 계정을 finalize → deleteUser → completed', async () => {
  const { handler, finalized, deleted, completed } = setup({
    due: [{ user_id: 'u1', scheduled_at: '2026-06-08T00:00:00Z', attempt_count: 0 }],
  });
  const res = await handler(post());
  assertEquals(res.status, 200);
  assertEquals(await res.json(), { processed: 1, completed: 1, failed: 0 });
  assertEquals(finalized, ['u1']);
  assertEquals(deleted, ['u1']);
  assertEquals(completed, [{ userId: 'u1', error: null }]);
});

Deno.test('두 번 돌려도 due가 비면 0 처리 (멱등)', async () => {
  const { handler } = setup({ due: [] });
  const res = await handler(post());
  assertEquals(await res.json(), { processed: 0, completed: 0, failed: 0 });
});

Deno.test('deleteUser 실패 시 기록하고 다음날 재시도', async () => {
  const { handler, completed } = setup({
    due: [{ user_id: 'u1', scheduled_at: '2026-06-08T00:00:00Z', attempt_count: 0 }],
    deleteError: new Error('auth fail'),
  });
  const res = await handler(post());
  assertEquals(res.status, 200);
  assertEquals(await res.json(), { processed: 1, completed: 0, failed: 1 });
  assertEquals(completed[0]?.error, 'auth fail');
});

Deno.test('인증 헤더 검사', () => {
  assertEquals(checkWorkerAuth('Bearer s', 's').ok, true);
  assertEquals(checkWorkerAuth('Bearer x', 's').ok, false);
  const missing = checkWorkerAuth('Bearer s', null);
  assertEquals(missing.ok, false);
  if (!missing.ok) assertEquals(missing.status, 500);
});

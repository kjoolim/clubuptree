import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';

import { createHandler, type CleanupCheck } from './handler.ts';

function setup(opts: { caller?: string | null; check?: CleanupCheck | Error; deleteError?: Error } = {}) {
  const deleted: string[] = [];
  const checked: string[] = [];
  const handler = createHandler({
    getCaller: (authorization) =>
      Promise.resolve(authorization === 'Bearer user-jwt' ? (opts.caller ?? 'user-b') : null),
    check: (userId) => {
      checked.push(userId);
      if (opts.check instanceof Error) return Promise.reject(opts.check);
      return Promise.resolve(opts.check ?? 'ok');
    },
    deleteUser: (userId) => {
      if (opts.deleteError) return Promise.reject(opts.deleteError);
      deleted.push(userId);
      return Promise.resolve();
    },
  });
  return { handler, deleted, checked };
}

function post(auth = 'Bearer user-jwt'): Request {
  return new Request('http://localhost/account-cleanup', {
    method: 'POST',
    headers: { Authorization: auth },
  });
}

async function code(res: Response): Promise<string> {
  return (await res.json()).error.code;
}

Deno.test('같은 이메일 계정이 따로 있는 빈 새 계정은 삭제한다', async () => {
  const { handler, deleted, checked } = setup();
  const res = await handler(post());
  assertEquals(res.status, 200);
  assertEquals(await res.json(), { deleted: true });
  assertEquals(checked, ['user-b']);
  assertEquals(deleted, ['user-b']);
});

Deno.test('클럽·기록·명부 연결이 있으면 ACCOUNT_NOT_EMPTY, 삭제하지 않는다 (TC-AUTH-06)', async () => {
  const { handler, deleted } = setup({ check: 'not_empty' });
  const res = await handler(post());
  assertEquals(res.status, 409);
  const body = await res.json();
  assertEquals(body.error.code, 'ACCOUNT_NOT_EMPTY');
  assertEquals(body.error.message_key, 'accountLink.errors.notEmpty');
  assertEquals(deleted, []);
});

Deno.test('같은 이메일 계정이 없는 계정은 FORBIDDEN (계정 삭제 기능이 아님)', async () => {
  const { handler, deleted } = setup({ check: 'no_conflict' });
  const res = await handler(post());
  assertEquals(res.status, 403);
  assertEquals(await code(res), 'FORBIDDEN');
  assertEquals(deleted, []);
});

Deno.test('세션이 없으면 UNAUTHENTICATED', async () => {
  const { handler, checked } = setup();
  const res = await handler(post('Bearer anon-key'));
  assertEquals(res.status, 401);
  assertEquals(await code(res), 'UNAUTHENTICATED');
  assertEquals(checked, []);
});

Deno.test('판정·삭제 실패는 INTERNAL', async () => {
  const a = setup({ check: new Error('db') });
  const r1 = await a.handler(post());
  assertEquals(r1.status, 500);
  assertEquals(await code(r1), 'INTERNAL');

  const b = setup({ deleteError: new Error('admin') });
  const r2 = await b.handler(post());
  assertEquals(r2.status, 500);
  assertEquals(await code(r2), 'INTERNAL');
});

Deno.test('POST 외 메서드는 METHOD_NOT_ALLOWED, OPTIONS는 CORS 응답', async () => {
  const { handler } = setup();
  const get = await handler(new Request('http://localhost/account-cleanup'));
  assertEquals(get.status, 405);
  assertEquals(await code(get), 'METHOD_NOT_ALLOWED');
  const preflight = await handler(
    new Request('http://localhost/account-cleanup', { method: 'OPTIONS' }),
  );
  assertEquals(preflight.status, 204);
});

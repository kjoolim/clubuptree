import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';

import { createHandler } from './handler.ts';

function setup(opts: {
  caller?: string | null;
  payload?: unknown;
  buildError?: Error;
  signed?: { url: string; expires_at: string } | null;
} = {}) {
  const handler = createHandler({
    getCaller: (authorization) =>
      Promise.resolve(authorization === 'Bearer user-jwt' ? (opts.caller ?? 'user-a') : null),
    buildExport: () => {
      if (opts.buildError) return Promise.reject(opts.buildError);
      return Promise.resolve(opts.payload ?? { profile: { id: 'user-a' } });
    },
    putSignedDownload: () => Promise.resolve(opts.signed === undefined ? null : opts.signed),
  });
  return { handler };
}

function post(auth = 'Bearer user-jwt'): Request {
  return new Request('http://localhost/account-export', {
    method: 'POST',
    headers: { Authorization: auth },
  });
}

Deno.test('서명 URL이 있으면 url·expires_at 반환', async () => {
  const { handler } = setup({
    signed: { url: 'https://example.test/x.json', expires_at: '2026-06-01T01:00:00.000Z' },
  });
  const res = await handler(post());
  assertEquals(res.status, 200);
  assertEquals(await res.json(), {
    url: 'https://example.test/x.json',
    expires_at: '2026-06-01T01:00:00.000Z',
  });
});

Deno.test('스토리지 없으면 JSON 인라인', async () => {
  const { handler } = setup({ signed: null, payload: { profile: { id: 'u' } } });
  const res = await handler(post());
  assertEquals(res.status, 200);
  assertEquals(await res.json(), {
    data: { profile: { id: 'u' } },
    url: null,
    expires_at: null,
  });
});

Deno.test('하루 한도 초과는 RATE_LIMITED', async () => {
  const { handler } = setup({ buildError: new Error('RATE_LIMITED') });
  const res = await handler(post());
  assertEquals(res.status, 429);
  assertEquals((await res.json()).error.code, 'RATE_LIMITED');
});

Deno.test('세션 없으면 UNAUTHENTICATED', async () => {
  const { handler } = setup();
  const res = await handler(post('Bearer anon'));
  assertEquals(res.status, 401);
});

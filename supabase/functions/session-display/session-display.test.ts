import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';

import { gateBrowserPost } from '../_shared/cors.ts';

Deno.test('session-display: OPTIONS는 CORS 204, GET은 405', async () => {
  const get = gateBrowserPost(new Request('http://localhost/session-display'));
  assert(get);
  assertEquals(get.status, 405);
  assertEquals((await get.json()).error, 'METHOD_NOT_ALLOWED');
  assertEquals(get.headers.get('Access-Control-Allow-Origin'), '*');

  const preflight = gateBrowserPost(
    new Request('http://localhost/session-display', { method: 'OPTIONS' }),
  );
  assert(preflight);
  assertEquals(preflight.status, 204);
  assert(preflight.headers.get('Access-Control-Allow-Headers')?.includes('apikey'));
});

Deno.test('session-display: POST는 gate를 통과한다', () => {
  const post = gateBrowserPost(
    new Request('http://localhost/session-display', { method: 'POST', body: '{}' }),
  );
  assertEquals(post, null);
});

import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { z } from 'https://esm.sh/zod@3.24.1';

import { gateBrowserPost } from '../_shared/cors.ts';

const memberSchema = z.object({
  display_name: z.string().trim().min(1).max(20),
});
const bodySchema = z.object({
  club_id: z.string().uuid(),
  members: z.array(memberSchema).min(1).max(200),
});

Deno.test('TC-EDGE-RS-01 roster-add body requires club_id and members', () => {
  const invalid = bodySchema.safeParse({ club_id: null, members: [] });
  assertEquals(invalid.success, false);
});

Deno.test('roster-add rejects more than 200 members', () => {
  const members = Array.from({ length: 201 }, (_, i) => ({ display_name: `m${i}` }));
  const parsed = bodySchema.safeParse({
    club_id: 'c1111111-1111-4111-8111-111111111111',
    members,
  });
  assertEquals(parsed.success, false);
});

Deno.test('POST 외 메서드는 METHOD_NOT_ALLOWED, OPTIONS는 CORS 응답', async () => {
  // handler.ts가 쓰는 gateBrowserPost(supabase-js 타입체크를 피하려 직접 검증)
  const get = gateBrowserPost(new Request('http://localhost/roster-add'));
  assert(get);
  assertEquals(get.status, 405);
  assertEquals((await get.json()).error, 'METHOD_NOT_ALLOWED');
  assertEquals(get.headers.get('Access-Control-Allow-Origin'), '*');
  assert(get.headers.get('Access-Control-Allow-Headers')?.includes('apikey'));

  const preflight = gateBrowserPost(new Request('http://localhost/roster-add', { method: 'OPTIONS' }));
  assert(preflight);
  assertEquals(preflight.status, 204);
  assert(preflight.headers.get('Access-Control-Allow-Headers')?.includes('apikey'));
  assertEquals(preflight.headers.get('Access-Control-Allow-Origin'), '*');
});

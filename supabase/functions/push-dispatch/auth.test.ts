import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { checkPushDispatchAuth } from './auth.ts';

Deno.test('auth: PUSH_DISPATCH_SECRET 없으면 500', () => {
  const a = checkPushDispatchAuth('Bearer x', undefined);
  assertEquals(a.ok, false);
  if (!a.ok) assertEquals(a.status, 500);
  const b = checkPushDispatchAuth('Bearer x', '');
  assertEquals(b.ok, false);
  if (!b.ok) assertEquals(b.status, 500);
});

Deno.test('auth: Bearer 불일치면 403 (service_role 대체 불가)', () => {
  const r = checkPushDispatchAuth('Bearer service-role-key', 'real-secret');
  assertEquals(r.ok, false);
  if (!r.ok) assertEquals(r.status, 403);
});

Deno.test('auth: 정확히 Bearer <secret> 이면 ok', () => {
  assertEquals(checkPushDispatchAuth('Bearer real-secret', 'real-secret'), { ok: true });
});

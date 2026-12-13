import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';

import { resolvePushCopy } from './resolveCopy.ts';

Deno.test('resolvePushCopy: bm.called 코트 번호', () => {
  const r = resolvePushCopy(
    'notif.bm.called.title',
    'notif.bm.called.body',
    { court_no: 2 },
  );
  assertEquals(r.title, '2번 코트로 와 주세요');
  assertEquals(r.body.includes('호출'), true);
});

Deno.test('resolvePushCopy: 미등록 키는 기본 제목', () => {
  const r = resolvePushCopy('unknown.title', 'unknown.body', {});
  assertEquals(r.title, 'ClubUpTree');
  assertEquals(r.body, '');
});

Deno.test('resolvePushCopy: level.up (T-050)', () => {
  const r = resolvePushCopy(
    'notif.level.up.title',
    'notif.level.up.body',
    { level: 12 },
  );
  assertEquals(r.title, '레벨 12 달성');
  assertEquals(r.body.includes('레벨'), true);
});

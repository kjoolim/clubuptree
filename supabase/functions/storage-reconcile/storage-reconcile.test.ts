import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';

import { checkWorkerAuth } from './auth.ts';
import { createHandler, type PurgeCandidate } from './handler.ts';

function setup(opts: {
  candidates?: PurgeCandidate[];
  listError?: Error;
  reconcileError?: Error;
  keysByPrefix?: Record<string, string[]>;
} = {}) {
  const deletedKeys: string[] = [];
  const purgedIds: string[][] = [];
  const handler = createHandler({
    nowIso: '2026-12-14T00:00:00.000Z',
    listPurgeable: () => {
      if (opts.listError) return Promise.reject(opts.listError);
      return Promise.resolve(opts.candidates ?? []);
    },
    listObjectKeys: (prefix) =>
      Promise.resolve(opts.keysByPrefix?.[prefix] ?? [`${prefix}lg.jpg`]),
    deleteObject: (key) => {
      deletedKeys.push(key);
      return Promise.resolve();
    },
    purgeHard: (ids) => {
      purgedIds.push(ids);
      return Promise.resolve(ids.length);
    },
    reconcileDb: () => {
      if (opts.reconcileError) return Promise.reject(opts.reconcileError);
      return Promise.resolve({ clubs: 2, alerts_enqueued: 0 });
    },
  });
  return { handler, deletedKeys, purgedIds };
}

function post(auth = 'Bearer secret'): Request {
  return new Request('http://localhost/storage-reconcile', {
    method: 'POST',
    headers: { Authorization: auth },
  });
}

Deno.test('storage-reconcile: OPTIONS는 CORS 204, GET은 405', async () => {
  const { handler } = setup();
  const pre = await handler(
    new Request('http://localhost/storage-reconcile', { method: 'OPTIONS' }),
  );
  assertEquals(pre.status, 204);
  assertEquals(pre.headers.get('Access-Control-Allow-Origin'), '*');

  const get = await handler(
    new Request('http://localhost/storage-reconcile', { method: 'GET' }),
  );
  assertEquals(get.status, 405);
});

Deno.test('후보 없으면 purge 0·대사만', async () => {
  const { handler, deletedKeys, purgedIds } = setup({ candidates: [] });
  const res = await handler(post());
  assertEquals(res.status, 200);
  assertEquals(await res.json(), {
    purge_candidates: 0,
    purged: 0,
    object_deletes: 0,
    reconcile: { clubs: 2, alerts_enqueued: 0 },
  });
  assertEquals(deletedKeys, []);
  assertEquals(purgedIds, []);
});

Deno.test('후보 R2 삭제 후 하드 삭제·대사', async () => {
  const cand: PurgeCandidate = {
    media_id: 'm1',
    club_id: 'c1',
    key_prefix: 'clubs/c1/albums/a1/m1/',
    deleted_at: '2026-11-01T00:00:00Z',
  };
  const { handler, deletedKeys, purgedIds } = setup({
    candidates: [cand],
    keysByPrefix: {
      'clubs/c1/albums/a1/m1/': [
        'clubs/c1/albums/a1/m1/lg.jpg',
        'clubs/c1/albums/a1/m1/th.jpg',
      ],
    },
  });
  const res = await handler(post());
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(body.purge_candidates, 1);
  assertEquals(body.purged, 1);
  assertEquals(body.object_deletes, 2);
  assertEquals(deletedKeys.length, 2);
  assertEquals(purgedIds, [['m1']]);
});

Deno.test('인증 헤더 검사', () => {
  assertEquals(checkWorkerAuth('Bearer s', 's').ok, true);
  assertEquals(checkWorkerAuth('Bearer x', 's').ok, false);
  const missing = checkWorkerAuth('Bearer s', null);
  assertEquals(missing.ok, false);
  if (!missing.ok) assertEquals(missing.status, 500);
});

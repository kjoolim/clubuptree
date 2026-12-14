import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';

import type { MediaRow, StorageSnapshot } from '../_shared/media/types.ts';
import { createHandler, type MediaDeleteDeps } from './handler.ts';

const CLUB = '11111111-1111-4111-8111-111111111111';
const USER = '33333333-3333-4333-8333-333333333333';
const OTHER = '44444444-4444-4444-8444-444444444444';
const MID = '55555555-5555-4555-8555-555555555555';

function row(over: Partial<MediaRow> = {}): MediaRow {
  return {
    id: MID,
    club_id: CLUB,
    album_id: '22222222-2222-4222-8222-222222222222',
    uploader_id: USER,
    kind: 'image',
    status: 'ready',
    key_prefix: 'x/',
    variants: { lg: { bytes: 1000 } },
    total_bytes: 1000,
    sha256: 'a'.repeat(64),
    reservation_id: null,
    ...over,
  };
}

function setup(opts: {
  caller?: string | null;
  admin?: boolean;
  serviceRole?: boolean;
  media?: MediaRow[];
} = {}) {
  let snap: StorageSnapshot = {
    used_bytes: 5000,
    reserved_bytes: 0,
    quota_bytes: 10_000,
    file_count: 3,
    last_alert_pct: 0,
  };
  const softDeleted: string[] = [];
  const deps: MediaDeleteDeps = {
    getCaller: async () => (opts.caller === undefined ? USER : opts.caller),
    isServiceRole: () => opts.serviceRole ?? false,
    isClubAdmin: async () => opts.admin ?? false,
    getMediaByIds: async () => opts.media ?? [row()],
    softDeleteMedia: async (ids) => {
      softDeleted.push(...ids);
    },
    markReportsRemoved: async () => {},
    deductUsage: async ({ bytes, files }) => {
      snap = {
        ...snap,
        used_bytes: Math.max(0, snap.used_bytes - bytes),
        file_count: Math.max(0, snap.file_count - files),
      };
      return snap;
    },
    nowMs: () => Date.parse('2026-06-01T00:00:00.000Z'),
  };
  return { handler: createHandler(deps), softDeleted, getSnap: () => snap };
}

function post(body: unknown): Request {
  return new Request('http://localhost/media-delete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer t' },
    body: JSON.stringify(body),
  });
}

Deno.test('delete OPTIONS CORS', async () => {
  const { handler } = setup();
  const pre = await handler(new Request('http://localhost/media-delete', { method: 'OPTIONS' }));
  assertEquals(pre.status, 204);
});

Deno.test('본인 삭제 성공 + 사용량 차감', async () => {
  const { handler, softDeleted, getSnap } = setup();
  const res = await handler(post({ media_ids: [MID] }));
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(body.deleted, [MID]);
  assertEquals(body.quota.used_bytes, 4000);
  assertEquals(softDeleted, [MID]);
  assertEquals(getSnap().file_count, 2);
});

Deno.test('운영진이 타인 미디어 삭제', async () => {
  const { handler } = setup({
    caller: OTHER,
    admin: true,
    media: [row({ uploader_id: USER })],
  });
  const res = await handler(post({ media_ids: [MID] }));
  assertEquals(res.status, 200);
  assertEquals((await res.json()).deleted, [MID]);
});

Deno.test('타인·비운영진 FORBIDDEN', async () => {
  const { handler } = setup({
    caller: OTHER,
    admin: false,
    media: [row({ uploader_id: USER })],
  });
  const res = await handler(post({ media_ids: [MID] }));
  assertEquals(res.status, 403);
  assertEquals((await res.json()).error.code, 'FORBIDDEN');
});

Deno.test('delete UNAUTHENTICATED', async () => {
  const { handler } = setup({ caller: null });
  const res = await handler(post({ media_ids: [MID] }));
  assertEquals(res.status, 401);
});

Deno.test('service_role은 업로더가 아니어도 삭제 (플랫폼 관리자)', async () => {
  const reports: string[][] = [];
  const softDeleted: string[] = [];
  const handler = createHandler({
    getCaller: async () => null,
    isServiceRole: () => true,
    isClubAdmin: async () => false,
    getMediaByIds: async () => [row({ uploader_id: USER })],
    softDeleteMedia: async (ids) => {
      softDeleted.push(...ids);
    },
    markReportsRemoved: async (ids) => {
      reports.push([...ids]);
    },
    deductUsage: async () => ({
      used_bytes: 0,
      reserved_bytes: 0,
      quota_bytes: 10_000,
      file_count: 0,
      last_alert_pct: 0,
    }),
    nowMs: () => Date.parse('2026-06-01T00:00:00.000Z'),
  });
  const res = await handler(post({ media_ids: [MID] }));
  assertEquals(res.status, 200);
  assertEquals((await res.json()).deleted, [MID]);
  assertEquals(softDeleted, [MID]);
  assertEquals(reports, [[MID]]);
});

Deno.test('serviceRole Bearer 헬퍼', async () => {
  const { isServiceRoleBearer } = await import('./serviceRole.ts');
  assertEquals(isServiceRoleBearer('Bearer secret-key', 'secret-key'), true);
  assertEquals(isServiceRoleBearer('Bearer wrong', 'secret-key'), false);
  assertEquals(isServiceRoleBearer(null, 'secret-key'), false);
});

Deno.test('동시 요청: 작성자·타인 Authorization 교차해도 각각 올바른 결과', async () => {
  const OWNER = USER;
  const STRANGER = OTHER;
  let snap: StorageSnapshot = {
    used_bytes: 5000,
    reserved_bytes: 0,
    quota_bytes: 10_000,
    file_count: 3,
    last_alert_pct: 0,
  };
  const softDeleted: string[] = [];
  const handler = createHandler({
    getCaller: async (authorization) => {
      await new Promise((r) => setTimeout(r, 5));
      if (authorization === 'Bearer owner') return OWNER;
      if (authorization === 'Bearer stranger') return STRANGER;
      return null;
    },
    isServiceRole: () => false,
    isClubAdmin: async () => {
      await new Promise((r) => setTimeout(r, 20));
      // 둘 다 비운영진 — 작성자만 삭제 가능
      return false;
    },
    getMediaByIds: async () => [row({ uploader_id: OWNER })],
    softDeleteMedia: async (ids) => {
      softDeleted.push(...ids);
    },
    markReportsRemoved: async () => {},
    deductUsage: async ({ bytes, files }) => {
      snap = {
        ...snap,
        used_bytes: Math.max(0, snap.used_bytes - bytes),
        file_count: Math.max(0, snap.file_count - files),
      };
      return snap;
    },
    nowMs: () => Date.parse('2026-06-01T00:00:00.000Z'),
  });

  const body = { media_ids: [MID] };
  const [ownerRes, strangerRes] = await Promise.all([
    handler(
      new Request('http://localhost/media-delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
        body: JSON.stringify(body),
      }),
    ),
    handler(
      new Request('http://localhost/media-delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer stranger' },
        body: JSON.stringify(body),
      }),
    ),
  ]);
  assertEquals(ownerRes.status, 200);
  assertEquals((await ownerRes.json()).deleted, [MID]);
  assertEquals(strangerRes.status, 403);
  assertEquals((await strangerRes.json()).error.code, 'FORBIDDEN');
});

import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';

import { createMemoryStorage } from '../_shared/providers/memoryStorage.ts';
import type { StorageSnapshot } from '../_shared/media/types.ts';
import { createHandler, type MediaUploadInitDeps } from './handler.ts';

const CLUB = '11111111-1111-4111-8111-111111111111';
const ALBUM = '22222222-2222-4222-8222-222222222222';
const USER = '33333333-3333-4333-8333-333333333333';
const SHA = 'a'.repeat(64);

function baseStorage(over: Partial<StorageSnapshot> = {}): StorageSnapshot {
  return {
    used_bytes: 0,
    reserved_bytes: 0,
    quota_bytes: 5 * 1024 ** 3,
    file_count: 0,
    last_alert_pct: 0,
    ...over,
  };
}

function setup(opts: {
  caller?: string | null;
  member?: boolean;
  admin?: boolean;
  albumVisibility?: 'members' | 'admins';
  duplicates?: { sha256: string; media_id: string }[];
  daily?: { bytes: number; files: number };
  storage?: StorageSnapshot;
  planOriginal?: boolean;
  maxVideoBytes?: number;
  idempotent?: unknown | null;
} = {}) {
  const storage = createMemoryStorage();
  let snap = opts.storage ?? baseStorage();
  const idemStore = new Map<string, unknown>();
  if (opts.idempotent != null) idemStore.set(`${USER}:k1`, opts.idempotent);
  const inserted: unknown[] = [];
  const deps: MediaUploadInitDeps = {
    getCaller: async () => (opts.caller === undefined ? USER : opts.caller),
    isClubMember: async () => opts.member ?? true,
    isClubAdmin: async () => opts.admin ?? false,
    getAlbum: async () => ({
      id: ALBUM,
      club_id: CLUB,
      visibility: opts.albumVisibility ?? 'members',
    }),
    findDuplicateSha256: async () => opts.duplicates ?? [],
    getDailyUsage: async () => opts.daily ?? { bytes: 0, files: 0 },
    lockAndReadStorage: async () => snap,
    getPlanLimits: async () => ({
      code: 'free',
      max_video_sec: 60,
      max_video_bytes: opts.maxVideoBytes ?? 200 * 1024 * 1024,
      original_quality: opts.planOriginal ?? false,
    }),
    createReservation: async () => '44444444-4444-4444-8444-444444444444',
    insertMediaReserved: async (rows) => {
      inserted.push(...rows);
    },
    bumpReserved: async (_c, bytes) => {
      snap = { ...snap, reserved_bytes: snap.reserved_bytes + bytes };
      return snap;
    },
    upsertDaily: async () => undefined,
    getIdempotent: async (uid, key) => idemStore.get(`${uid}:${key}`) ?? null,
    saveIdempotent: async (uid, key, response) => {
      idemStore.set(`${uid}:${key}`, response);
    },
    storage,
    nowMs: () => Date.parse('2026-06-01T00:00:00.000Z'),
    newId: () => '55555555-5555-4555-8555-555555555555',
    utcDay: () => '2026-06-01',
  };
  return { handler: createHandler(deps), storage, inserted, idemStore, getSnap: () => snap };
}

function post(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request('http://localhost/media-upload-init', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer t', ...headers },
    body: JSON.stringify(body),
  });
}

const goodFile = {
  client_id: 'tmp-1',
  kind: 'image' as const,
  mime: 'image/jpeg',
  sha256: SHA,
  variants: { orig: 0, lg: 1000, th: 100 },
  width: 100,
  height: 80,
};

Deno.test('OPTIONS는 CORS 204, GET은 405', async () => {
  const { handler } = setup();
  const pre = await handler(new Request('http://localhost/media-upload-init', { method: 'OPTIONS' }));
  assertEquals(pre.status, 204);
  assertEquals(pre.headers.get('Access-Control-Allow-Origin'), '*');
  const get = await handler(new Request('http://localhost/media-upload-init', { method: 'GET' }));
  assertEquals(get.status, 405);
  assertEquals(get.headers.get('Access-Control-Allow-Origin'), '*');
});

Deno.test('성공: 예약·서명 URL·quota', async () => {
  const { handler, inserted } = setup();
  const res = await handler(post({ club_id: CLUB, album_id: ALBUM, files: [goodFile] }));
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(body.reservation_id, '44444444-4444-4444-8444-444444444444');
  assertEquals(body.files[0].client_id, 'tmp-1');
  assertEquals(typeof body.files[0].uploads.lg.url, 'string');
  assertEquals(body.files[0].uploads.orig, undefined);
  assertEquals(body.quota.reserved_bytes, 1100);
  assertEquals(inserted.length, 1);
});

Deno.test('UNAUTHENTICATED', async () => {
  const { handler } = setup({ caller: null });
  const res = await handler(post({ club_id: CLUB, album_id: ALBUM, files: [goodFile] }));
  assertEquals(res.status, 401);
  assertEquals((await res.json()).error.code, 'UNAUTHENTICATED');
});

Deno.test('FORBIDDEN 비회원', async () => {
  const { handler } = setup({ member: false });
  const res = await handler(post({ club_id: CLUB, album_id: ALBUM, files: [goodFile] }));
  assertEquals(res.status, 403);
  assertEquals((await res.json()).error.code, 'FORBIDDEN');
});

Deno.test('QUOTA_EXCEEDED', async () => {
  const { handler } = setup({
    storage: baseStorage({ used_bytes: 5 * 1024 ** 3 - 100, reserved_bytes: 0 }),
  });
  const res = await handler(post({ club_id: CLUB, album_id: ALBUM, files: [goodFile] }));
  assertEquals(res.status, 402);
  assertEquals((await res.json()).error.code, 'QUOTA_EXCEEDED');
});

Deno.test('DAILY_LIMIT_EXCEEDED', async () => {
  const { handler } = setup({ daily: { bytes: 1024 ** 3, files: 0 } });
  const res = await handler(post({ club_id: CLUB, album_id: ALBUM, files: [goodFile] }));
  assertEquals(res.status, 429);
  assertEquals((await res.json()).error.code, 'DAILY_LIMIT_EXCEEDED');
});

Deno.test('DUPLICATE_MEDIA', async () => {
  const { handler } = setup({
    duplicates: [{ sha256: SHA, media_id: '66666666-6666-4666-8666-666666666666' }],
  });
  const res = await handler(post({ club_id: CLUB, album_id: ALBUM, files: [goodFile] }));
  assertEquals(res.status, 409);
  const body = await res.json();
  assertEquals(body.error.code, 'DUPLICATE_MEDIA');
  assertEquals(body.error.details.duplicates[0].client_id, 'tmp-1');
});

Deno.test('FILE_TOO_LARGE 영상', async () => {
  const { handler } = setup({ maxVideoBytes: 1000 });
  const res = await handler(
    post({
      club_id: CLUB,
      album_id: ALBUM,
      files: [
        {
          client_id: 'v1',
          kind: 'video',
          mime: 'video/mp4',
          sha256: 'b'.repeat(64),
          variants: { orig: 0, lg: 5000, th: 100 },
          duration_ms: 1000,
        },
      ],
    }),
  );
  assertEquals(res.status, 413);
  assertEquals((await res.json()).error.code, 'FILE_TOO_LARGE');
});

Deno.test('UNSUPPORTED_TYPE', async () => {
  const { handler } = setup();
  const res = await handler(
    post({
      club_id: CLUB,
      album_id: ALBUM,
      files: [{ ...goodFile, mime: 'application/pdf' }],
    }),
  );
  assertEquals(res.status, 415);
  assertEquals((await res.json()).error.code, 'UNSUPPORTED_TYPE');
});

Deno.test('멱등키 재요청 시 같은 응답', async () => {
  const cached = { reservation_id: 'cached', files: [], quota: {} };
  const { handler } = setup({ idempotent: cached });
  const res = await handler(
    post(
      { club_id: CLUB, album_id: ALBUM, files: [goodFile] },
      { 'Idempotency-Key': 'k1' },
    ),
  );
  assertEquals(res.status, 200);
  assertEquals(await res.json(), cached);
});

Deno.test('동시 요청: 회원·비회원 Authorization 교차해도 각각 올바른 결과', async () => {
  const MEMBER = USER;
  const OUTSIDER = '99999999-9999-4999-8999-999999999999';
  const members = new Set([MEMBER]);
  let snap = baseStorage();
  const storage = createMemoryStorage();
  const handler = createHandler({
    getCaller: async (authorization) => {
      await new Promise((r) => setTimeout(r, 5));
      if (authorization === 'Bearer member') return MEMBER;
      if (authorization === 'Bearer outsider') return OUTSIDER;
      return null;
    },
    isClubMember: async (userId) => {
      await new Promise((r) => setTimeout(r, 20));
      return members.has(userId);
    },
    isClubAdmin: async () => false,
    getAlbum: async () => ({ id: ALBUM, club_id: CLUB, visibility: 'members' }),
    findDuplicateSha256: async () => [],
    getDailyUsage: async () => ({ bytes: 0, files: 0 }),
    lockAndReadStorage: async () => snap,
    getPlanLimits: async () => ({
      code: 'free',
      max_video_sec: 60,
      max_video_bytes: 200 * 1024 * 1024,
      original_quality: false,
    }),
    createReservation: async () => '44444444-4444-4444-8444-444444444444',
    insertMediaReserved: async () => undefined,
    bumpReserved: async (_c, bytes) => {
      snap = { ...snap, reserved_bytes: snap.reserved_bytes + bytes };
      return snap;
    },
    upsertDaily: async () => undefined,
    getIdempotent: async () => null,
    saveIdempotent: async () => undefined,
    storage,
    nowMs: () => Date.parse('2026-06-01T00:00:00.000Z'),
    newId: () => crypto.randomUUID(),
    utcDay: () => '2026-06-01',
  });

  const body = { club_id: CLUB, album_id: ALBUM, files: [goodFile] };
  const [memberRes, outsiderRes] = await Promise.all([
    handler(post(body, { Authorization: 'Bearer member' })),
    handler(post(body, { Authorization: 'Bearer outsider' })),
  ]);
  assertEquals(memberRes.status, 200);
  assertEquals(outsiderRes.status, 403);
  assertEquals((await outsiderRes.json()).error.code, 'FORBIDDEN');
});

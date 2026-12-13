import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';

import { createMemoryStorage } from '../_shared/providers/memoryStorage.ts';
import type { MediaRow, ReservationRow, StorageSnapshot } from '../_shared/media/types.ts';
import { createHandler, type MediaUploadCompleteDeps } from './handler.ts';

const CLUB = '11111111-1111-4111-8111-111111111111';
const ALBUM = '22222222-2222-4222-8222-222222222222';
const USER = '33333333-3333-4333-8333-333333333333';
const RES = '44444444-4444-4444-8444-444444444444';
const MID = '55555555-5555-4555-8555-555555555555';

function jpegBytes(): Uint8Array {
  return Uint8Array.of(0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
}

function pngBytes(): Uint8Array {
  return Uint8Array.of(
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 0, 0, 0, 0,
  );
}

function reservation(over: Partial<ReservationRow> = {}): ReservationRow {
  return {
    id: RES,
    club_id: CLUB,
    user_id: USER,
    bytes: 1100,
    expires_at: '2026-06-01T01:00:00.000Z',
    completed_at: null,
    ...over,
  };
}

function media(over: Partial<MediaRow> = {}): MediaRow {
  return {
    id: MID,
    club_id: CLUB,
    album_id: ALBUM,
    uploader_id: USER,
    kind: 'image',
    status: 'reserved',
    key_prefix: `clubs/${CLUB}/albums/${ALBUM}/${MID}/`,
    variants: { lg: { bytes: 1000, mime: 'image/jpeg' }, th: { bytes: 100, mime: 'image/jpeg' } },
    total_bytes: 1100,
    sha256: 'a'.repeat(64),
    reservation_id: RES,
    ...over,
  };
}

function setup(opts: {
  caller?: string | null;
  reservation?: ReservationRow | null;
  media?: MediaRow[];
  putJpeg?: boolean;
  putPngAsJpeg?: boolean;
  putMissing?: boolean;
  sizeOverride?: number;
  /** 기본 false — r2/minio와 동일하게 HEAD·매직 검증 */
  trustClaimedBytes?: boolean;
  /** storage.name 위조(가드 테스트). 기본 memory */
  storageNameOverride?: 'memory' | 'r2' | 'minio';
} = {}) {
  const mem = createMemoryStorage();
  const row = (opts.media ?? [media()])[0]!;
  if (!opts.putMissing) {
    const body = opts.putPngAsJpeg ? pngBytes() : jpegBytes();
    const size = opts.sizeOverride ?? body.length;
    // pad to declared size for HEAD contentLength
    const padded = new Uint8Array(size);
    padded.set(body.slice(0, Math.min(body.length, size)));
    mem.putObject(
      `clubs/${CLUB}/albums/${ALBUM}/${row.id}/lg.jpg`,
      padded,
      'image/jpeg',
    );
    mem.putObject(
      `clubs/${CLUB}/albums/${ALBUM}/${row.id}/th.jpg`,
      jpegBytes(),
      'image/jpeg',
    );
  }

  let snap: StorageSnapshot = {
    used_bytes: 0,
    reserved_bytes: 1100,
    quota_bytes: 10_000,
    file_count: 0,
    last_alert_pct: 0,
  };
  const alerts: number[] = [];
  const deleted: string[] = [];
  const ready: string[] = [];

  const deps: MediaUploadCompleteDeps = {
    getCaller: async () => (opts.caller === undefined ? USER : opts.caller),
    getReservation: async () =>
      opts.reservation === undefined ? reservation() : opts.reservation,
    listReservationMedia: async () => opts.media ?? [media()],
    deleteMedia: async (ids) => {
      deleted.push(...ids);
    },
    markMediaReady: async (id) => {
      ready.push(id);
    },
    settleStorage: async ({ releaseReserved, addUsed, addFiles }) => {
      snap = {
        ...snap,
        reserved_bytes: Math.max(0, snap.reserved_bytes - releaseReserved),
        used_bytes: snap.used_bytes + addUsed,
        file_count: snap.file_count + addFiles,
      };
      return snap;
    },
    completeReservation: async () => undefined,
    listClubAdmins: async () => [USER],
    enqueueThresholdAlert: async ({ pct }) => {
      alerts.push(pct);
    },
    updateLastAlertPct: async (_c, pct) => {
      snap = { ...snap, last_alert_pct: pct };
    },
    storage: opts.storageNameOverride && opts.storageNameOverride !== 'memory'
      ? ({ ...mem, name: opts.storageNameOverride } as typeof mem)
      : mem,
    trustClaimedBytes: opts.trustClaimedBytes,
    nowMs: () => Date.parse('2026-06-01T00:00:00.000Z'),
  };
  return { handler: createHandler(deps), alerts, deleted, ready, getSnap: () => snap };
}

function post(body: unknown): Request {
  return new Request('http://localhost/media-upload-complete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer t' },
    body: JSON.stringify(body),
  });
}

Deno.test('complete OPTIONS CORS', async () => {
  const { handler } = setup();
  const pre = await handler(
    new Request('http://localhost/media-upload-complete', { method: 'OPTIONS' }),
  );
  assertEquals(pre.status, 204);
});

Deno.test('complete 성공: ready + 실제 크기', async () => {
  const { handler, ready } = setup({ sizeOverride: 2048 });
  const res = await handler(post({ reservation_id: RES, completed: [MID], failed: [] }));
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(body.ready, [MID]);
  assertEquals(body.rejected, []);
  assertEquals(ready, [MID]);
  assertEquals(body.quota.used_bytes, 2048 + jpegBytes().length);
});

Deno.test('매직 바이트 불일치 → 거부·삭제', async () => {
  const { handler, deleted } = setup({ putPngAsJpeg: true });
  const res = await handler(post({ reservation_id: RES, completed: [MID], failed: [] }));
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(body.ready, []);
  assertEquals(body.rejected[0].code, 'MAGIC_MISMATCH');
  assertEquals(deleted.includes(MID), true);
});

Deno.test('예약 만료', async () => {
  const { handler } = setup({
    reservation: reservation({ expires_at: '2025-01-01T00:00:00.000Z' }),
  });
  const res = await handler(post({ reservation_id: RES, completed: [MID], failed: [] }));
  assertEquals(res.status, 409);
  assertEquals((await res.json()).error.code, 'RESERVATION_EXPIRED');
});

Deno.test('80% 임계 통과 시 알림 1건', async () => {
  // quota 10000, after used ~8000+ → alert 80
  const { handler, alerts } = setup({ sizeOverride: 8500 });
  // reserved starts 1100; settle releases 1100 and adds 8500+th
  const res = await handler(post({ reservation_id: RES, completed: [MID], failed: [] }));
  assertEquals(res.status, 200);
  assertEquals(alerts.length, 1);
  assertEquals(alerts[0], 80);
});

Deno.test('complete UNAUTHENTICATED', async () => {
  const { handler } = setup({ caller: null });
  const res = await handler(post({ reservation_id: RES, completed: [MID], failed: [] }));
  assertEquals(res.status, 401);
});

Deno.test('객체 없으면 UPLOAD_INCOMPLETE (HEAD 검증, trust 끔)', async () => {
  const { handler, deleted } = setup({ putMissing: true, trustClaimedBytes: false });
  const res = await handler(post({ reservation_id: RES, completed: [MID], failed: [] }));
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(body.ready, []);
  assertEquals(body.rejected[0].code, 'UPLOAD_INCOMPLETE');
  assertEquals(deleted.includes(MID), true);
});

Deno.test('trustClaimedBytes+memory: 객체 없어도 claimed로 ready (dev)', async () => {
  const { handler, ready } = setup({ putMissing: true, trustClaimedBytes: true });
  const res = await handler(post({ reservation_id: RES, completed: [MID], failed: [] }));
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(body.ready, [MID]);
  assertEquals(body.rejected, []);
  assertEquals(ready, [MID]);
});

Deno.test('trustClaimedBytes=true여도 storage.name=r2면 HEAD 검증 유지', async () => {
  const { handler, deleted } = setup({
    putMissing: true,
    trustClaimedBytes: true,
    storageNameOverride: 'r2',
  });
  const res = await handler(post({ reservation_id: RES, completed: [MID], failed: [] }));
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(body.ready, []);
  assertEquals(body.rejected[0].code, 'UPLOAD_INCOMPLETE');
  assertEquals(deleted.includes(MID), true);
});

Deno.test('요청 body의 trustClaimedBytes는 무시되고 HEAD·매직이 유지된다', async () => {
  // deps.trustClaimedBytes 미설정(false) — 클라이언트가 body에 넣어도 zod가 버리고 검증 유지
  const { handler, deleted } = setup({ putPngAsJpeg: true });
  const res = await handler(
    post({
      reservation_id: RES,
      completed: [MID],
      failed: [],
      trustClaimedBytes: true,
    }),
  );
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(body.ready, []);
  assertEquals(body.rejected[0].code, 'MAGIC_MISMATCH');
  assertEquals(deleted.includes(MID), true);
});


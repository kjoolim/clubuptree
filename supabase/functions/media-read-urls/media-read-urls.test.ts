import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';

import { createMemoryStorage } from '../_shared/providers/memoryStorage.ts';
import type { AlbumRow, MediaRow } from '../_shared/media/types.ts';
import { createHandler, type MediaReadUrlsDeps } from './handler.ts';

const CLUB = '11111111-1111-4111-8111-111111111111';
const ALBUM_M = '22222222-2222-4222-8222-222222222221';
const ALBUM_A = '22222222-2222-4222-8222-222222222222';
const USER = '33333333-3333-4333-8333-333333333333';
const MID1 = '55555555-5555-4555-8555-555555555551';
const MID2 = '55555555-5555-4555-8555-555555555552';

function row(id: string, albumId: string): MediaRow {
  return {
    id,
    club_id: CLUB,
    album_id: albumId,
    uploader_id: USER,
    kind: 'image',
    status: 'ready',
    key_prefix: `clubs/${CLUB}/albums/${albumId}/${id}/`,
    variants: { th: { bytes: 10, mime: 'image/jpeg' }, lg: { bytes: 100, mime: 'image/jpeg' } },
    total_bytes: 110,
    sha256: 'a'.repeat(64),
    reservation_id: null,
  };
}

function setup(opts: { caller?: string | null; member?: boolean; admin?: boolean } = {}) {
  const deps: MediaReadUrlsDeps = {
    getCaller: async () => (opts.caller === undefined ? USER : opts.caller),
    isClubMember: async () => opts.member ?? true,
    isClubAdmin: async () => opts.admin ?? false,
    getMediaByIds: async () => [row(MID1, ALBUM_M), row(MID2, ALBUM_A)],
    getAlbumsByIds: async () =>
      [
        { id: ALBUM_M, club_id: CLUB, visibility: 'members' },
        { id: ALBUM_A, club_id: CLUB, visibility: 'admins' },
      ] satisfies AlbumRow[],
    storage: createMemoryStorage(),
    nowMs: () => Date.parse('2026-06-01T00:00:00.000Z'),
  };
  return createHandler(deps);
}

function post(body: unknown): Request {
  return new Request('http://localhost/media-read-urls', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer t' },
    body: JSON.stringify(body),
  });
}

Deno.test('read-urls OPTIONS CORS', async () => {
  const handler = setup();
  const pre = await handler(new Request('http://localhost/media-read-urls', { method: 'OPTIONS' }));
  assertEquals(pre.status, 204);
});

Deno.test('회원 성공: members 앨범만', async () => {
  const handler = setup({ admin: false });
  const res = await handler(post({ media_ids: [MID1, MID2], variant: 'th' }));
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(typeof body.urls[MID1].url, 'string');
  assertEquals(body.urls[MID2], undefined);
});

Deno.test('운영진은 admins 앨범도 포함', async () => {
  const handler = setup({ admin: true });
  const res = await handler(post({ media_ids: [MID1, MID2], variant: 'th' }));
  const body = await res.json();
  assertEquals(typeof body.urls[MID1].url, 'string');
  assertEquals(typeof body.urls[MID2].url, 'string');
});

Deno.test('100개 초과 VALIDATION_FAILED', async () => {
  const handler = setup();
  const ids = Array.from({ length: 101 }, (_, i) => {
    const hex = (i + 1).toString(16).padStart(12, '0');
    return `55555555-5555-4555-8555-${hex}`;
  });
  const res = await handler(post({ media_ids: ids, variant: 'th' }));
  assertEquals(res.status, 422);
  assertEquals((await res.json()).error.code, 'VALIDATION_FAILED');
});

Deno.test('read-urls UNAUTHENTICATED', async () => {
  const handler = setup({ caller: null });
  const res = await handler(post({ media_ids: [MID1], variant: 'th' }));
  assertEquals(res.status, 401);
});

Deno.test('숨긴 미디어는 일반 회원 URL 제외, 작성자·운영진은 포함', async () => {
  const OTHER = '44444444-4444-4444-8444-444444444444';
  const hidden = row(MID1, ALBUM_M);
  hidden.status = 'hidden';
  hidden.uploader_id = USER;

  const make = (caller: string, admin: boolean) =>
    createHandler({
      getCaller: async () => caller,
      isClubMember: async () => true,
      isClubAdmin: async () => admin,
      getMediaByIds: async () => [hidden],
      getAlbumsByIds: async () => [{ id: ALBUM_M, club_id: CLUB, visibility: 'members' }],
      storage: createMemoryStorage(),
      nowMs: () => Date.parse('2026-06-01T00:00:00.000Z'),
    });

  const memberRes = await make(OTHER, false)(post({ media_ids: [MID1], variant: 'th' }));
  assertEquals((await memberRes.json()).urls[MID1], undefined);

  const ownerRes = await make(USER, false)(post({ media_ids: [MID1], variant: 'th' }));
  assertEquals(typeof (await ownerRes.json()).urls[MID1].url, 'string');

  const adminRes = await make(OTHER, true)(post({ media_ids: [MID1], variant: 'th' }));
  assertEquals(typeof (await adminRes.json()).urls[MID1].url, 'string');
});

Deno.test('동시 요청: 회원·비회원 Authorization 교차해도 각각 올바른 결과', async () => {
  const MEMBER = USER;
  const OUTSIDER = '99999999-9999-4999-8999-999999999999';
  const members = new Set([MEMBER]);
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
    getMediaByIds: async () => [row(MID1, ALBUM_M)],
    getAlbumsByIds: async () => [{ id: ALBUM_M, club_id: CLUB, visibility: 'members' }],
    storage: createMemoryStorage(),
    nowMs: () => Date.parse('2026-06-01T00:00:00.000Z'),
  });

  const body = { media_ids: [MID1], variant: 'th' as const };
  const [memberRes, outsiderRes] = await Promise.all([
    handler(
      new Request('http://localhost/media-read-urls', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer member' },
        body: JSON.stringify(body),
      }),
    ),
    handler(
      new Request('http://localhost/media-read-urls', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer outsider' },
        body: JSON.stringify(body),
      }),
    ),
  ]);
  assertEquals(memberRes.status, 200);
  const memberBody = await memberRes.json();
  assertEquals(typeof memberBody.urls[MID1].url, 'string');
  assertEquals(outsiderRes.status, 200);
  const outsiderBody = await outsiderRes.json();
  // 비회원은 클럽 미디어 URL 없음 (항목 제외)
  assertEquals(outsiderBody.urls[MID1], undefined);
});

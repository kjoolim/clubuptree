import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';

import { gateBrowserPost } from '../_shared/cors.ts';
import { handler, type ScorecardOcrDeps } from './handler.ts';
import { createMockProvider } from './provider.ts';
import {
  MAX_IMAGE_BYTES,
  decodeBase64Image,
  ocrResponseSchema,
  requestSchema,
} from './schema.ts';

const EVENT = 'c1111111-1111-4111-8111-111111111111';
const CLUB = 'a1111111-1111-4111-8111-111111111111';
const USER = 'b1111111-1111-4111-8111-111111111111';
const ATTENDEE = 'd1111111-1111-4111-8111-111111111111';

/** 1×1 PNG */
const TINY_PNG_B64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function baseDeps(over: Partial<ScorecardOcrDeps> = {}): ScorecardOcrDeps {
  return {
    getUserId: async () => USER,
    getEventClubId: async () => CLUB,
    isClubAdmin: async () => true,
    consumeQuota: async () => ({ ok: true, remaining: 19 }),
    provider: createMockProvider({
      rows: [
        {
          name: '김민수',
          holes: Array.from({ length: 18 }, () => 5),
          out: 45,
          in: 45,
          total: 90,
          confidence: { name: 0.9, total: 0.85 },
        },
      ],
    }),
    ...over,
  };
}

function post(body: unknown, deps?: ScorecardOcrDeps) {
  return handler(
    new Request('http://localhost/scorecard-ocr', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer test',
      },
      body: JSON.stringify(body),
    }),
    deps ?? baseDeps(),
  );
}

const validBody = {
  event_id: EVENT,
  holes: 18 as const,
  attendees: [{ user_id: ATTENDEE, name: '김민수' }],
  images: [{ mime: 'image/jpeg' as const, data_base64: TINY_PNG_B64 }],
};

Deno.test('OPTIONS는 CORS 204, GET은 405', async () => {
  const get = gateBrowserPost(new Request('http://localhost/scorecard-ocr'));
  assert(get);
  assertEquals(get.status, 405);
  assertEquals(get.headers.get('Access-Control-Allow-Origin'), '*');
  assert(get.headers.get('Access-Control-Allow-Headers')?.includes('apikey'));

  const preflight = gateBrowserPost(
    new Request('http://localhost/scorecard-ocr', { method: 'OPTIONS' }),
  );
  assert(preflight);
  assertEquals(preflight.status, 204);
  assertEquals(preflight.headers.get('Access-Control-Allow-Origin'), '*');
  assert(preflight.headers.get('Access-Control-Allow-Headers')?.includes('apikey'));
});

Deno.test('handler OPTIONS/GET도 CORS 헤더', async () => {
  const pre = await handler(
    new Request('http://localhost/scorecard-ocr', { method: 'OPTIONS' }),
    baseDeps(),
  );
  assertEquals(pre.status, 204);
  assertEquals(pre.headers.get('Access-Control-Allow-Origin'), '*');

  const get = await handler(new Request('http://localhost/scorecard-ocr'), baseDeps());
  assertEquals(get.status, 405);
  assertEquals(get.headers.get('Access-Control-Allow-Origin'), '*');
});

Deno.test('권한 없음 401', async () => {
  const res = await post(validBody, baseDeps({ getUserId: async () => null }));
  assertEquals(res.status, 401);
  assertEquals(res.headers.get('Access-Control-Allow-Origin'), '*');
  const body = await res.json();
  assertEquals(body.error.code, 'UNAUTHORIZED');
});

Deno.test('비운영진 403', async () => {
  const res = await post(validBody, baseDeps({ isClubAdmin: async () => false }));
  assertEquals(res.status, 403);
  assertEquals((await res.json()).error.code, 'FORBIDDEN');
});

Deno.test('크기 초과 400', async () => {
  const big = 'A'.repeat(Math.floor(MAX_IMAGE_BYTES * 1.5));
  // invalid base64 length is ok — decode may fail; use real oversized bytes via padded valid-ish
  const oversize = btoa(String.fromCharCode(...Array.from({ length: 100 }, () => 1)));
  // Force size check: mock decode path by building huge base64 of zeros
  const hugeB64 = btoa('x'.repeat(MAX_IMAGE_BYTES + 10));
  const res = await post(
    {
      ...validBody,
      images: [{ mime: 'image/jpeg', data_base64: hugeB64 }],
    },
    baseDeps(),
  );
  assertEquals(res.status, 400);
  assertEquals((await res.json()).error.code, 'VALIDATION_FAILED');
  void oversize;
  void big;
});

Deno.test('스키마 불일치 공급자 응답 거부', async () => {
  const res = await post(
    validBody,
    baseDeps({
      provider: {
        async extract() {
          return { rows: [{ name: 'x' }] } as never;
        },
      },
    }),
  );
  assertEquals(res.status, 502);
  assertEquals((await res.json()).error.code, 'OCR_SCHEMA_INVALID');
});

Deno.test('동시 요청에도 userId deps가 섞이지 않음', async () => {
  let seen: string[] = [];
  const mk = (uid: string): ScorecardOcrDeps =>
    baseDeps({
      getUserId: async () => {
        seen.push(uid);
        await new Promise((r) => setTimeout(r, 5));
        return uid;
      },
      isClubAdmin: async (id) => id === uid,
    });

  const [a, b] = await Promise.all([
    post(validBody, mk('u1111111-1111-4111-8111-111111111111')),
    post(validBody, mk('u2222222-2222-4222-8222-222222222222')),
  ]);
  assertEquals(a.status, 200);
  assertEquals(b.status, 200);
  assertEquals(seen.length, 2);
  assert(seen.includes('u1111111-1111-4111-8111-111111111111'));
  assert(seen.includes('u2222222-2222-4222-8222-222222222222'));
});

Deno.test('정상 mock 인식', async () => {
  const res = await post(validBody);
  assertEquals(res.status, 200);
  assertEquals(res.headers.get('Access-Control-Allow-Origin'), '*');
  const body = await res.json();
  assertEquals(body.rows.length, 1);
  assertEquals(body.rows[0].name, '김민수');
  assertEquals(body.remaining, 19);
});

Deno.test('rate limit 429', async () => {
  const res = await post(
    validBody,
    baseDeps({ consumeQuota: async () => ({ ok: false, code: 'RATE_LIMITED' }) }),
  );
  assertEquals(res.status, 429);
  assertEquals((await res.json()).error.code, 'RATE_LIMITED');
});

Deno.test('requestSchema rejects 4 images', () => {
  const parsed = requestSchema.safeParse({
    ...validBody,
    images: Array.from({ length: 4 }, () => ({
      mime: 'image/jpeg',
      data_base64: TINY_PNG_B64,
    })),
  });
  assertEquals(parsed.success, false);
});

Deno.test('ocrResponseSchema accepts fixture', () => {
  const ok = ocrResponseSchema.safeParse({
    rows: [
      {
        name: 'A',
        holes: Array.from({ length: 9 }, () => 4),
        total: 36,
      },
    ],
  });
  assertEquals(ok.success, true);
});

Deno.test('decodeBase64Image roundtrip length', () => {
  const bytes = decodeBase64Image(TINY_PNG_B64);
  assert(bytes.byteLength > 10);
});

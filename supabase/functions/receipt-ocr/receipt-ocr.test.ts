import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';

import { gateBrowserPost } from '../_shared/cors.ts';
import { handler, type ReceiptOcrDeps } from './handler.ts';
import {
  createMockProvider,
  resolveFallbackModel,
  resolvePrimaryModel,
  resolveProvider,
} from './provider.ts';
import { MAX_IMAGE_BYTES, requestSchema } from './schema.ts';

const ITEM = 'c1111111-1111-4111-8111-111111111111';
const CLUB = 'a1111111-1111-4111-8111-111111111111';
const USER = 'b1111111-1111-4111-8111-111111111111';

const TINY_PNG_B64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function baseDeps(over: Partial<ReceiptOcrDeps> = {}): ReceiptOcrDeps {
  return {
    getUserId: async () => USER,
    getItemClubId: async () => CLUB,
    canRunReceiptOcr: async () => true,
    consumeQuota: async () => ({ ok: true, remaining: 19 }),
    provider: createMockProvider(),
    primaryModel: 'mock',
    logCalls: () => {},
    ...over,
  };
}

function post(body: unknown, deps?: ReceiptOcrDeps) {
  return handler(
    new Request('http://localhost/receipt-ocr', {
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
  item_id: ITEM,
  club_id: CLUB,
  images: [{ mime: 'image/jpeg' as const, data_base64: TINY_PNG_B64 }],
};

Deno.test('OPTIONS는 CORS 204, GET은 405', async () => {
  const get = gateBrowserPost(new Request('http://localhost/receipt-ocr'));
  assert(get);
  assertEquals(get.status, 405);
  assertEquals(get.headers.get('Access-Control-Allow-Origin'), '*');

  const preflight = gateBrowserPost(
    new Request('http://localhost/receipt-ocr', { method: 'OPTIONS' }),
  );
  assert(preflight);
  assertEquals(preflight.status, 204);
  assert(preflight.headers.get('Access-Control-Allow-Headers')?.includes('apikey'));
});

Deno.test('handler OPTIONS/GET도 CORS 헤더', async () => {
  const pre = await handler(
    new Request('http://localhost/receipt-ocr', { method: 'OPTIONS' }),
    baseDeps(),
  );
  assertEquals(pre.status, 204);
  assertEquals(pre.headers.get('Access-Control-Allow-Origin'), '*');

  const get = await handler(new Request('http://localhost/receipt-ocr'), baseDeps());
  assertEquals(get.status, 405);
});

Deno.test('권한 없음 401', async () => {
  const res = await post(validBody, baseDeps({ getUserId: async () => null }));
  assertEquals(res.status, 401);
  assertEquals((await res.json()).error.code, 'UNAUTHORIZED');
});

Deno.test('수금자·운영진 아니면 403', async () => {
  const res = await post(validBody, baseDeps({ canRunReceiptOcr: async () => false }));
  assertEquals(res.status, 403);
  assertEquals((await res.json()).error.code, 'FORBIDDEN');
});

Deno.test('요청 스키마 검증 실패 400', async () => {
  const res = await post({ item_id: 'bad', club_id: CLUB, images: [] });
  assertEquals(res.status, 400);
  assertEquals((await res.json()).error.code, 'VALIDATION_FAILED');
});

Deno.test('크기 초과 400', async () => {
  const hugeB64 = btoa('x'.repeat(MAX_IMAGE_BYTES + 10));
  const res = await post({
    ...validBody,
    images: [{ mime: 'image/jpeg', data_base64: hugeB64 }],
  });
  assertEquals(res.status, 400);
  assertEquals((await res.json()).error.code, 'VALIDATION_FAILED');
});

Deno.test('일일 한도 초과 429', async () => {
  const res = await post(
    validBody,
    baseDeps({ consumeQuota: async () => ({ ok: false, code: 'RATE_LIMITED' }) }),
  );
  assertEquals(res.status, 429);
  assertEquals((await res.json()).error.code, 'RATE_LIMITED');
});

Deno.test('스키마 불일치 공급자 응답 거부', async () => {
  const res = await post(
    validBody,
    baseDeps({
      provider: {
        async extract() {
          return { store_name: 1, date: null, total: null, items: [] } as never;
        },
      },
    }),
  );
  assertEquals(res.status, 502);
  assertEquals((await res.json()).error.code, 'OCR_SCHEMA_INVALID');
});

Deno.test('성공 시 store_name·total·items·remaining', async () => {
  const res = await post(validBody);
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(body.store_name, '테스트 식당');
  assertEquals(body.total, 45000);
  assertEquals(body.remaining, 19);
  assertEquals(body.items.length, 1);
  assertEquals(typeof body.needs_review, 'boolean');
});

Deno.test('requestSchema는 최대 3장', () => {
  const images = Array.from({ length: 4 }, () => ({
    mime: 'image/jpeg' as const,
    data_base64: TINY_PNG_B64,
  }));
  assertEquals(
    requestSchema.safeParse({ item_id: ITEM, club_id: CLUB, images }).success,
    false,
  );
});

Deno.test('OCR_PROVIDER mock 기본·모델 env', () => {
  const env = {
    get: (k: string) =>
      ({ OCR_PROVIDER: 'mock', OCR_MODEL: 'custom', OCR_FALLBACK_MODEL: 'fb' }[k]),
  };
  const setup = resolveProvider(env);
  assertEquals(setup.kind, 'mock');
  assertEquals(resolvePrimaryModel('anthropic', env), 'custom');
  assertEquals(resolveFallbackModel(env), 'fb');
});

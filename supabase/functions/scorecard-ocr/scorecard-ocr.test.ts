import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';

import { gateBrowserPost } from '../_shared/cors.ts';
import { handler, type ScorecardOcrDeps } from './handler.ts';
import {
  DEFAULT_OCR_MODELS,
  FALLBACK_NEEDS_REVIEW_RATIO,
  confidenceNeedsReviewRatio,
  createMockProvider,
  extractWithOptionalFallback,
  resolveFallbackModel,
  resolvePrimaryModel,
  resolveProvider,
} from './provider.ts';
import {
  MAX_IMAGE_BYTES,
  decodeBase64Image,
  filterRowsToAllowedNames,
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
    resolveMemberGroup: async () => ({
      ok: true,
      clubId: CLUB,
      attendees: [{ user_id: ATTENDEE, name: '김민수' }],
    }),
    consumeAdminQuota: async () => ({ ok: true, remaining: 19 }),
    consumeMemberQuota: async () => ({ ok: true, remaining: 2 }),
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
    primaryModel: 'mock',
    logCalls: () => {},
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
    baseDeps({ consumeAdminQuota: async () => ({ ok: false, code: 'RATE_LIMITED' }) }),
  );
  assertEquals(res.status, 429);
  assertEquals((await res.json()).error.code, 'RATE_LIMITED');
});

Deno.test('member 모드 비참석·설정 거부 403', async () => {
  const res = await post(
    { ...validBody, mode: 'member' },
    baseDeps({
      isClubAdmin: async () => false,
      resolveMemberGroup: async () => ({ ok: false, code: 'FORBIDDEN' }),
    }),
  );
  assertEquals(res.status, 403);
  assertEquals((await res.json()).error.code, 'FORBIDDEN');
});

Deno.test('member 모드 다른 조 줄은 필터한다', async () => {
  const res = await post(
    { ...validBody, mode: 'member' },
    baseDeps({
      isClubAdmin: async () => false,
      resolveMemberGroup: async () => ({
        ok: true,
        clubId: CLUB,
        attendees: [{ user_id: ATTENDEE, name: '김민수' }],
      }),
      provider: createMockProvider({
        rows: [
          {
            name: '김민수',
            holes: Array.from({ length: 18 }, () => 5),
            total: 90,
            confidence: { name: 0.9, total: 0.9 },
          },
          {
            name: '다른조사람',
            holes: Array.from({ length: 18 }, () => 4),
            total: 72,
            confidence: { name: 0.9, total: 0.9 },
          },
        ],
      }),
    }),
  );
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(body.rows.length, 1);
  assertEquals(body.rows[0].name, '김민수');
});

Deno.test('filterRowsToAllowedNames 단위', () => {
  const filtered = filterRowsToAllowedNames(
    [
      { name: '김 민수', holes: Array.from({ length: 9 }, () => 4), total: 36 },
      { name: '외부', holes: Array.from({ length: 9 }, () => 5), total: 45 },
    ],
    ['김민수'],
  );
  assertEquals(filtered.length, 1);
  assertEquals(filtered[0]?.name, '김 민수');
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

Deno.test('OCR_MODEL 미설정 시 provider별 기본 모델', () => {
  const empty = { get: () => undefined };
  assertEquals(resolvePrimaryModel('anthropic', empty), DEFAULT_OCR_MODELS.anthropic);
  assertEquals(resolvePrimaryModel('openai', empty), DEFAULT_OCR_MODELS.openai);
  assertEquals(DEFAULT_OCR_MODELS.anthropic, 'claude-haiku-5-5');
  assertEquals(DEFAULT_OCR_MODELS.openai, 'gpt-5.4-nano');
});

Deno.test('OCR_MODEL env가 기본값을 덮어쓴다', () => {
  const env = {
    get: (k: string) => (k === 'OCR_MODEL' ? 'custom-model-x' : undefined),
  };
  assertEquals(resolvePrimaryModel('anthropic', env), 'custom-model-x');
  assertEquals(resolvePrimaryModel('openai', env), 'custom-model-x');
});

Deno.test('OCR_FALLBACK_MODEL 미설정이면 undefined, 설정 시 값', () => {
  assertEquals(resolveFallbackModel({ get: () => undefined }), undefined);
  assertEquals(
    resolveFallbackModel({
      get: (k: string) => (k === 'OCR_FALLBACK_MODEL' ? 'big-model' : undefined),
    }),
    'big-model',
  );
});

Deno.test('resolveProvider가 모델 env를 반영한다', () => {
  const setup = resolveProvider({
    get: (k: string) => {
      if (k === 'OCR_PROVIDER') return 'anthropic';
      if (k === 'OCR_API_KEY') return 'test-key';
      if (k === 'OCR_MODEL') return 'env-primary';
      if (k === 'OCR_FALLBACK_MODEL') return 'env-fallback';
      return undefined;
    },
  });
  assertEquals(setup.kind, 'anthropic');
  assertEquals(setup.primaryModel, 'env-primary');
  assertEquals(setup.fallbackModel, 'env-fallback');
});

Deno.test('확인 필요 칸 비율 계산', () => {
  const high = confidenceNeedsReviewRatio({
    rows: [
      {
        name: 'A',
        holes: Array.from({ length: 9 }, () => 4),
        confidence: { name: 0.4, total: 0.4, holes: [0.4, 0.4] },
      },
    ],
  });
  assertEquals(high, 1);
  assert(high >= FALLBACK_NEEDS_REVIEW_RATIO);

  const low = confidenceNeedsReviewRatio({
    rows: [
      {
        name: 'A',
        holes: Array.from({ length: 9 }, () => 4),
        confidence: { name: 0.95, total: 0.9, holes: [0.9, 0.9] },
      },
    ],
  });
  assertEquals(low, 0);
});

Deno.test('fallback 없으면 1회만 호출', async () => {
  const models: string[] = [];
  const calls: number[] = [];
  await extractWithOptionalFallback({
    provider: {
      async extract({ model }) {
        models.push(model);
        return {
          rows: [
            {
              name: 'A',
              holes: Array.from({ length: 9 }, () => 4),
              confidence: { name: 0.2, total: 0.2 },
            },
          ],
        };
      },
    },
    primaryModel: 'primary',
    images: [],
    prompt: 'p',
    logCalls: (n) => calls.push(n),
  });
  assertEquals(models, ['primary']);
  assertEquals(calls, [1]);
});

Deno.test('확인 필요 비율 높고 fallback 있으면 2회', async () => {
  const models: string[] = [];
  const calls: number[] = [];
  await extractWithOptionalFallback({
    provider: {
      async extract({ model }) {
        models.push(model);
        return {
          rows: [
            {
              name: 'A',
              holes: Array.from({ length: 9 }, () => 4),
              confidence: { name: 0.2, total: 0.2, holes: [0.1, 0.1] },
            },
          ],
        };
      },
    },
    primaryModel: 'primary',
    fallbackModel: 'fallback',
    images: [],
    prompt: 'p',
    logCalls: (n) => calls.push(n),
  });
  assertEquals(models, ['primary', 'fallback']);
  assertEquals(calls, [2]);
});

Deno.test('확인 필요 비율 낮으면 fallback 있어도 1회', async () => {
  const models: string[] = [];
  await extractWithOptionalFallback({
    provider: {
      async extract({ model }) {
        models.push(model);
        return {
          rows: [
            {
              name: 'A',
              holes: Array.from({ length: 9 }, () => 4),
              confidence: { name: 0.95, total: 0.9 },
            },
          ],
        };
      },
    },
    primaryModel: 'primary',
    fallbackModel: 'fallback',
    images: [],
    prompt: 'p',
    logCalls: () => {},
  });
  assertEquals(models, ['primary']);
});

Deno.test('성공 응답에 model·usage 필드 없음', async () => {
  const res = await post(validBody);
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals('model' in body, false);
  assertEquals('usage' in body, false);
  assertEquals('token_usage' in body, false);
  assert(Array.isArray(body.rows));
});

/**
 * Vision OCR 공급자 어댑터. OCR_PROVIDER=anthropic|openai|mock
 * OCR_API_KEY·OCR_MODEL·OCR_FALLBACK_MODEL은 Deno.env에서만 읽고
 * 모델명·토큰 usage·키는 응답에 넣지 않는다. 서버 로그는 호출 개수만.
 */
import { ocrResponseSchema, type OcrResponse } from './schema.ts';

export type OcrImage = { mime: 'image/jpeg' | 'image/png'; bytes: Uint8Array };

export type OcrProvider = {
  extract(input: {
    images: OcrImage[];
    prompt: string;
    model: string;
    signal?: AbortSignal;
  }): Promise<OcrResponse>;
};

export type ResolvedOcrSetup = {
  kind: 'mock' | 'anthropic' | 'openai';
  provider: OcrProvider;
  primaryModel: string;
  fallbackModel?: string;
};

/** 확인 필요(낮은 신뢰도) 칸 비율이 이 값 이상이면 OCR_FALLBACK_MODEL로 1회 재시도 */
export const FALLBACK_NEEDS_REVIEW_RATIO = 0.3;
export const LOW_CONFIDENCE = 0.7;

export const DEFAULT_OCR_MODELS = {
  anthropic: 'claude-haiku-5-5',
  openai: 'gpt-5.4-nano',
} as const;

function bytesToBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]!);
  return btoa(s);
}

function parseModelJson(text: string): unknown {
  const trimmed = text.trim();
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = fence?.[1]?.trim() ?? trimmed;
  return JSON.parse(raw);
}

export function resolvePrimaryModel(
  kind: 'anthropic' | 'openai',
  env: { get: (k: string) => string | undefined },
): string {
  const fromEnv = env.get('OCR_MODEL')?.trim();
  if (fromEnv) return fromEnv;
  return DEFAULT_OCR_MODELS[kind];
}

export function resolveFallbackModel(
  env: { get: (k: string) => string | undefined },
): string | undefined {
  const fromEnv = env.get('OCR_FALLBACK_MODEL')?.trim();
  return fromEnv ? fromEnv : undefined;
}

/** 신뢰도 칸 중 확인 필요(<0.7) 비율. confidence 없으면 0. */
export function confidenceNeedsReviewRatio(result: OcrResponse): number {
  let total = 0;
  let low = 0;
  for (const row of result.rows) {
    const c = row.confidence;
    if (!c) continue;
    const cells: number[] = [];
    if (c.name != null) cells.push(c.name);
    if (c.total != null) cells.push(c.total);
    if (c.holes) {
      for (const h of c.holes) {
        if (Number.isFinite(h)) cells.push(h);
      }
    }
    for (const v of cells) {
      total += 1;
      if (v < LOW_CONFIDENCE) low += 1;
    }
  }
  if (total === 0) return 0;
  return low / total;
}

/** 월 사용량 집계용. 키·이미지·이름·모델명·토큰 없이 호출 개수만. */
export function logOcrCallCount(calls: number): void {
  console.log(JSON.stringify({ scorecard_ocr_calls: calls }));
}

export async function extractWithOptionalFallback(input: {
  provider: OcrProvider;
  primaryModel: string;
  fallbackModel?: string;
  images: OcrImage[];
  prompt: string;
  signal?: AbortSignal;
  logCalls?: (calls: number) => void;
}): Promise<OcrResponse> {
  const log = input.logCalls ?? logOcrCallCount;
  let calls = 1;
  let result = await input.provider.extract({
    images: input.images,
    prompt: input.prompt,
    model: input.primaryModel,
    signal: input.signal,
  });

  if (
    input.fallbackModel &&
    confidenceNeedsReviewRatio(result) >= FALLBACK_NEEDS_REVIEW_RATIO
  ) {
    calls = 2;
    result = await input.provider.extract({
      images: input.images,
      prompt: input.prompt,
      model: input.fallbackModel,
      signal: input.signal,
    });
  }

  log(calls);
  return result;
}

export function createMockProvider(fixture?: OcrResponse): OcrProvider {
  return {
    async extract() {
      return (
        fixture ?? {
          rows: [
            {
              name: '김민수',
              holes: Array.from({ length: 18 }, () => 5),
              out: 45,
              in: 45,
              total: 90,
              confidence: { name: 0.95, total: 0.9 },
            },
          ],
        }
      );
    },
  };
}

export function createAnthropicProvider(apiKey: string): OcrProvider {
  return {
    async extract({ images, prompt, model, signal }) {
      const content: unknown[] = [{ type: 'text', text: prompt }];
      for (const img of images) {
        content.push({
          type: 'image',
          source: {
            type: 'base64',
            media_type: img.mime,
            data: bytesToBase64(img.bytes),
          },
        });
      }
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        signal,
        headers: {
          'content-type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model,
          max_tokens: 4096,
          messages: [{ role: 'user', content }],
        }),
      });
      if (!res.ok) {
        throw new Error(`OCR_PROVIDER_FAILED:${res.status}`);
      }
      const body = await res.json() as {
        content?: { type: string; text?: string }[];
      };
      const text = body.content?.find((c) => c.type === 'text')?.text ?? '';
      return ocrResponseSchema.parse(parseModelJson(text));
    },
  };
}

export function createOpenAiProvider(apiKey: string): OcrProvider {
  return {
    async extract({ images, prompt, model, signal }) {
      const content: unknown[] = [{ type: 'text', text: prompt }];
      for (const img of images) {
        content.push({
          type: 'image_url',
          image_url: {
            url: `data:${img.mime};base64,${bytesToBase64(img.bytes)}`,
          },
        });
      }
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        signal,
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'system',
              content:
                'Return only JSON: {"rows":[{"name":string,"holes":(int|null)[],"out":int|null,"in":int|null,"total":int|null,"confidence":object}]}',
            },
            { role: 'user', content },
          ],
        }),
      });
      if (!res.ok) {
        throw new Error(`OCR_PROVIDER_FAILED:${res.status}`);
      }
      const body = await res.json() as {
        choices?: { message?: { content?: string } }[];
      };
      const text = body.choices?.[0]?.message?.content ?? '';
      return ocrResponseSchema.parse(parseModelJson(text));
    },
  };
}

export function resolveProvider(env: {
  get: (k: string) => string | undefined;
}): ResolvedOcrSetup {
  const provider = (env.get('OCR_PROVIDER') ?? 'mock').toLowerCase();
  if (provider === 'mock') {
    return {
      kind: 'mock',
      provider: createMockProvider(),
      primaryModel: 'mock',
      fallbackModel: resolveFallbackModel(env),
    };
  }
  const key = env.get('OCR_API_KEY');
  if (!key) throw new Error('OCR_NOT_CONFIGURED');
  if (provider === 'anthropic') {
    return {
      kind: 'anthropic',
      provider: createAnthropicProvider(key),
      primaryModel: resolvePrimaryModel('anthropic', env),
      fallbackModel: resolveFallbackModel(env),
    };
  }
  if (provider === 'openai') {
    return {
      kind: 'openai',
      provider: createOpenAiProvider(key),
      primaryModel: resolvePrimaryModel('openai', env),
      fallbackModel: resolveFallbackModel(env),
    };
  }
  throw new Error('OCR_NOT_CONFIGURED');
}

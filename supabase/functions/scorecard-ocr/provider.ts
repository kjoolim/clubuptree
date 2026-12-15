/**
 * Vision OCR 공급자 어댑터. OCR_PROVIDER=anthropic|openai|mock
 * 공통은 _shared/ocrVision.ts. 키·모델명·토큰은 응답에 넣지 않는다.
 */
import {
  callAnthropicVision,
  callOpenAiVision,
  DEFAULT_OCR_MODELS,
  resolveFallbackModel,
  resolveOcrProviderKind,
  resolvePrimaryModel,
  type OcrImage,
} from '../_shared/ocrVision.ts';
import { ocrResponseSchema, type OcrResponse } from './schema.ts';

export type { OcrImage };
export { DEFAULT_OCR_MODELS, resolveFallbackModel, resolvePrimaryModel };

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

const SYSTEM_SHAPE =
  'Return only JSON: {"rows":[{"name":string,"holes":(int|null)[],"out":int|null,"in":int|null,"total":int|null,"confidence":object}]}';

export function createAnthropicProvider(apiKey: string): OcrProvider {
  return {
    async extract({ images, prompt, model, signal }) {
      const raw = await callAnthropicVision({
        apiKey,
        model,
        prompt,
        images,
        signal,
      });
      return ocrResponseSchema.parse(raw);
    },
  };
}

export function createOpenAiProvider(apiKey: string): OcrProvider {
  return {
    async extract({ images, prompt, model, signal }) {
      const raw = await callOpenAiVision({
        apiKey,
        model,
        prompt,
        system: SYSTEM_SHAPE,
        images,
        signal,
      });
      return ocrResponseSchema.parse(raw);
    },
  };
}

export function resolveProvider(env: {
  get: (k: string) => string | undefined;
}): ResolvedOcrSetup {
  const kind = resolveOcrProviderKind(env);
  if (kind === 'mock') {
    return {
      kind: 'mock',
      provider: createMockProvider(),
      primaryModel: 'mock',
      fallbackModel: resolveFallbackModel(env),
    };
  }
  const key = env.get('OCR_API_KEY');
  if (!key) throw new Error('OCR_NOT_CONFIGURED');
  if (kind === 'anthropic') {
    return {
      kind: 'anthropic',
      provider: createAnthropicProvider(key),
      primaryModel: resolvePrimaryModel('anthropic', env),
      fallbackModel: resolveFallbackModel(env),
    };
  }
  return {
    kind: 'openai',
    provider: createOpenAiProvider(key),
    primaryModel: resolvePrimaryModel('openai', env),
    fallbackModel: resolveFallbackModel(env),
  };
}

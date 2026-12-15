/**
 * 영수증 Vision OCR. scorecard-ocr와 _shared/ocrVision + 동일 OCR_* env (CLU-186).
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
import { receiptOcrResponseSchema, type ReceiptOcrResponse } from './schema.ts';

export type { OcrImage };
export { DEFAULT_OCR_MODELS, resolveFallbackModel, resolvePrimaryModel };

export type OcrProvider = {
  extract(input: {
    images: OcrImage[];
    prompt: string;
    model: string;
    signal?: AbortSignal;
  }): Promise<ReceiptOcrResponse>;
};

export type ResolvedOcrSetup = {
  kind: 'mock' | 'anthropic' | 'openai';
  provider: OcrProvider;
  primaryModel: string;
  fallbackModel?: string;
};

export const FALLBACK_NEEDS_REVIEW_RATIO = 0.3;
export const LOW_CONFIDENCE = 0.7;

export function confidenceNeedsReviewRatio(result: ReceiptOcrResponse): number {
  const c = result.confidence;
  if (!c) return 0;
  const cells: number[] = [];
  if (c.store_name != null) cells.push(c.store_name);
  if (c.date != null) cells.push(c.date);
  if (c.total != null) cells.push(c.total);
  if (cells.length === 0) return 0;
  const low = cells.filter((v) => v < LOW_CONFIDENCE).length;
  return low / cells.length;
}

export function withNeedsReview(result: ReceiptOcrResponse): ReceiptOcrResponse {
  const ratio = confidenceNeedsReviewRatio(result);
  return {
    ...result,
    needs_review: result.needs_review === true || ratio >= FALLBACK_NEEDS_REVIEW_RATIO,
  };
}

export function logOcrCallCount(calls: number): void {
  console.log(JSON.stringify({ receipt_ocr_calls: calls }));
}

export async function extractWithOptionalFallback(input: {
  provider: OcrProvider;
  primaryModel: string;
  fallbackModel?: string;
  images: OcrImage[];
  prompt: string;
  signal?: AbortSignal;
  logCalls?: (calls: number) => void;
}): Promise<ReceiptOcrResponse> {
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
  return withNeedsReview(result);
}

export function createMockProvider(fixture?: ReceiptOcrResponse): OcrProvider {
  return {
    async extract() {
      return (
        fixture ?? {
          store_name: '테스트 식당',
          date: '2026-12-15',
          total: 45000,
          currency: 'KRW',
          items: [{ name: '정식', qty: 3, amount: 45000 }],
          confidence: { store_name: 0.95, date: 0.9, total: 0.92 },
          needs_review: false,
        }
      );
    },
  };
}

const SYSTEM_SHAPE =
  'Return only JSON: {"store_name":string|null,"date":string|null,"total":int|null,"currency":"KRW","items":[{"name":string,"qty":int|null,"amount":int|null}],"confidence":{"store_name":0-1,"date":0-1,"total":0-1},"needs_review":boolean}';

export function createAnthropicProvider(apiKey: string): OcrProvider {
  return {
    async extract({ images, prompt, model, signal }) {
      const raw = await callAnthropicVision({
        apiKey,
        model,
        prompt,
        images,
        signal,
        maxTokens: 2048,
      });
      return receiptOcrResponseSchema.parse(raw);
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
      return receiptOcrResponseSchema.parse(raw);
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

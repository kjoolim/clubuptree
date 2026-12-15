/**
 * Vision OCR 공통 (scorecard-ocr · receipt-ocr). CLU-182/186
 * OCR_PROVIDER|OCR_API_KEY|OCR_MODEL|OCR_FALLBACK_MODEL — 키·모델명·토큰은 로그/응답에 넣지 않음.
 */

export const DEFAULT_OCR_MODELS = {
  anthropic: 'claude-haiku-5-5',
  openai: 'gpt-5.4-nano',
} as const;

export type OcrImage = { mime: 'image/jpeg' | 'image/png'; bytes: Uint8Array };

export type OcrProviderKind = 'mock' | 'anthropic' | 'openai';

export function bytesToBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]!);
  return btoa(s);
}

export function parseModelJson(text: string): unknown {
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

export function resolveOcrProviderKind(
  env: { get: (k: string) => string | undefined },
): OcrProviderKind {
  const provider = (env.get('OCR_PROVIDER') ?? 'mock').toLowerCase();
  if (provider === 'mock' || provider === 'anthropic' || provider === 'openai') {
    return provider;
  }
  throw new Error('OCR_NOT_CONFIGURED');
}

export async function callAnthropicVision(input: {
  apiKey: string;
  model: string;
  prompt: string;
  images: OcrImage[];
  signal?: AbortSignal;
  maxTokens?: number;
}): Promise<unknown> {
  const content: unknown[] = [{ type: 'text', text: input.prompt }];
  for (const img of input.images) {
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
    signal: input.signal,
    headers: {
      'content-type': 'application/json',
      'x-api-key': input.apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: input.model,
      max_tokens: input.maxTokens ?? 4096,
      messages: [{ role: 'user', content }],
    }),
  });
  if (!res.ok) throw new Error(`OCR_PROVIDER_FAILED:${res.status}`);
  const body = (await res.json()) as {
    content?: { type: string; text?: string }[];
  };
  const text = body.content?.find((c) => c.type === 'text')?.text ?? '';
  return parseModelJson(text);
}

export async function callOpenAiVision(input: {
  apiKey: string;
  model: string;
  prompt: string;
  system: string;
  images: OcrImage[];
  signal?: AbortSignal;
}): Promise<unknown> {
  const content: unknown[] = [{ type: 'text', text: input.prompt }];
  for (const img of input.images) {
    content.push({
      type: 'image_url',
      image_url: {
        url: `data:${img.mime};base64,${bytesToBase64(img.bytes)}`,
      },
    });
  }
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    signal: input.signal,
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${input.apiKey}`,
    },
    body: JSON.stringify({
      model: input.model,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: input.system },
        { role: 'user', content },
      ],
    }),
  });
  if (!res.ok) throw new Error(`OCR_PROVIDER_FAILED:${res.status}`);
  const body = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const text = body.choices?.[0]?.message?.content ?? '';
  return parseModelJson(text);
}

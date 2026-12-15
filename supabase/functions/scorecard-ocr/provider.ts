/**
 * Vision OCR 공급자 어댑터. OCR_PROVIDER=anthropic|openai|mock
 * OCR_API_KEY는 Deno.env에서만 읽고 로그·응답에 넣지 않는다.
 */
import { ocrResponseSchema, type OcrResponse } from './schema.ts';

export type OcrImage = { mime: 'image/jpeg' | 'image/png'; bytes: Uint8Array };

export type OcrProvider = {
  extract(input: {
    images: OcrImage[];
    prompt: string;
    signal?: AbortSignal;
  }): Promise<OcrResponse>;
};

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
    async extract({ images, prompt, signal }) {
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
          model: 'claude-sonnet-4-20250514',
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
    async extract({ images, prompt, signal }) {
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
          model: 'gpt-4o',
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
}): OcrProvider {
  const provider = (env.get('OCR_PROVIDER') ?? 'mock').toLowerCase();
  if (provider === 'mock') return createMockProvider();
  const key = env.get('OCR_API_KEY');
  if (!key) throw new Error('OCR_NOT_CONFIGURED');
  if (provider === 'anthropic') return createAnthropicProvider(key);
  if (provider === 'openai') return createOpenAiProvider(key);
  throw new Error('OCR_NOT_CONFIGURED');
}

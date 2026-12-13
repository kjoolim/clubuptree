/**
 * 로컬·Deno 테스트용 인메모리 StorageProvider (T-070).
 */
import type {
  GetRangeResult,
  HeadObjectResult,
  ListObjectEntry,
  SignUrlInput,
  SignedUrl,
  StorageProvider,
} from './storage.ts';

type MemObject = {
  body: Uint8Array;
  contentType: string;
  updatedAtMs: number;
};

export type MemoryStorage = StorageProvider & {
  putObject(key: string, body: Uint8Array, contentType?: string): void;
  clear(): void;
  size(): number;
};

export function createMemoryStorage(): MemoryStorage {
  const objects = new Map<string, MemObject>();

  return {
    name: 'memory',

    putObject(key: string, body: Uint8Array, contentType = 'application/octet-stream') {
      objects.set(key, {
        body: new Uint8Array(body),
        contentType,
        updatedAtMs: Date.now(),
      });
    },

    clear() {
      objects.clear();
    },

    size() {
      return objects.size;
    },

    async signUrl(input: SignUrlInput): Promise<SignedUrl> {
      const expiresAtMs = Date.now() + input.expiresInSec * 1000;
      const url = `memory://local/${encodeURIComponent(input.key)}?exp=${expiresAtMs}&m=${input.method}`;
      const headers: Record<string, string> = {};
      if (input.method === 'PUT' && input.contentType) {
        headers['Content-Type'] = input.contentType;
      }
      return { url, method: input.method, headers, expiresAtMs };
    },

    async headObject(key: string): Promise<HeadObjectResult> {
      const obj = objects.get(key);
      if (!obj) return { exists: false };
      return {
        exists: true,
        contentLength: obj.body.byteLength,
        contentType: obj.contentType,
        etag: `"${obj.body.byteLength.toString(16)}"`,
      };
    },

    async deleteObject(key: string): Promise<void> {
      objects.delete(key);
    },

    async listObjects(prefix: string, maxKeys = 1000): Promise<ListObjectEntry[]> {
      const out: ListObjectEntry[] = [];
      for (const [key, obj] of objects) {
        if (!key.startsWith(prefix)) continue;
        out.push({
          key,
          size: obj.body.byteLength,
          lastModifiedMs: obj.updatedAtMs,
        });
        if (out.length >= maxKeys) break;
      }
      return out.sort((a, b) => a.key.localeCompare(b.key));
    },

    async getObjectRange(
      key: string,
      start: number,
      endInclusive: number,
    ): Promise<GetRangeResult> {
      const obj = objects.get(key);
      if (!obj) throw new Error(`memory object not found: ${key}`);
      const end = Math.min(endInclusive, obj.body.byteLength - 1);
      if (start < 0 || start > end) throw new Error('invalid range');
      return {
        bytes: obj.body.slice(start, end + 1),
        contentType: obj.contentType,
      };
    },
  };
}

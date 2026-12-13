/**
 * S3 호환 StorageProvider — Cloudflare R2 · 로컬 MinIO (T-070, 03 §4).
 * aws4fetch로 SigV4 서명. 시크릿은 설정 객체로만 주입 (로그 금지).
 */
import { AwsClient } from 'https://esm.sh/aws4fetch@1.0.20';

import type {
  GetRangeResult,
  HeadObjectResult,
  ListObjectEntry,
  S3CompatibleConfig,
  SignUrlInput,
  SignedUrl,
  StorageProvider,
} from './storage.ts';

export function createS3CompatibleProvider(config: S3CompatibleConfig): StorageProvider {
  const endpoint = config.endpoint.replace(/\/$/, '');
  const client = new AwsClient({
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    region: config.region,
    service: 's3',
  });

  function objectUrl(key: string): string {
    const encoded = key.split('/').map(encodeURIComponent).join('/');
    if (config.forcePathStyle) {
      return `${endpoint}/${config.bucket}/${encoded}`;
    }
    // virtual-hosted: https://<bucket>.<host>/<key>
    const u = new URL(endpoint);
    return `${u.protocol}//${config.bucket}.${u.host}/${encoded}`;
  }

  return {
    name: config.name,

    async signUrl(input: SignUrlInput): Promise<SignedUrl> {
      const expiresAtMs = Date.now() + input.expiresInSec * 1000;
      const headers: Record<string, string> = {};
      if (input.method === 'PUT' && input.contentType) {
        headers['Content-Type'] = input.contentType;
      }
      // 서명 전에 X-Amz-Expires를 넣어 쿼리 서명에 포함한다.
      const reqUrl = new URL(objectUrl(input.key));
      reqUrl.searchParams.set('X-Amz-Expires', String(input.expiresInSec));
      const signed = await client.sign(
        new Request(reqUrl.toString(), { method: input.method, headers }),
        { aws: { signQuery: true } },
      );
      return {
        url: signed.url,
        method: input.method,
        headers: { ...headers },
        expiresAtMs,
      };
    },

    async headObject(key: string): Promise<HeadObjectResult> {
      const res = await client.fetch(objectUrl(key), { method: 'HEAD' });
      if (res.status === 404) return { exists: false };
      if (!res.ok) throw new Error(`HEAD failed: ${res.status}`);
      const len = res.headers.get('content-length');
      return {
        exists: true,
        contentLength: len != null ? Number(len) : undefined,
        contentType: res.headers.get('content-type') ?? undefined,
        etag: res.headers.get('etag') ?? undefined,
      };
    },

    async deleteObject(key: string): Promise<void> {
      const res = await client.fetch(objectUrl(key), { method: 'DELETE' });
      if (!res.ok && res.status !== 404) {
        throw new Error(`DELETE failed: ${res.status}`);
      }
    },

    async listObjects(prefix: string, maxKeys = 1000): Promise<ListObjectEntry[]> {
      const url = new URL(
        config.forcePathStyle ? `${endpoint}/${config.bucket}` : endpoint,
      );
      if (!config.forcePathStyle) {
        // virtual-hosted list: https://bucket.host/
        const u = new URL(endpoint);
        url.host = `${config.bucket}.${u.host}`;
        url.protocol = u.protocol;
        url.pathname = '/';
      }
      url.searchParams.set('list-type', '2');
      url.searchParams.set('prefix', prefix);
      url.searchParams.set('max-keys', String(maxKeys));
      const res = await client.fetch(url.toString(), { method: 'GET' });
      if (!res.ok) throw new Error(`LIST failed: ${res.status}`);
      const xml = await res.text();
      return parseListObjectsV2(xml);
    },

    async getObjectRange(
      key: string,
      start: number,
      endInclusive: number,
    ): Promise<GetRangeResult> {
      const res = await client.fetch(objectUrl(key), {
        method: 'GET',
        headers: { Range: `bytes=${start}-${endInclusive}` },
      });
      if (!res.ok && res.status !== 206) {
        throw new Error(`GET range failed: ${res.status}`);
      }
      const buf = new Uint8Array(await res.arrayBuffer());
      return {
        bytes: buf,
        contentType: res.headers.get('content-type') ?? undefined,
      };
    },
  };
}

/** ListObjectsV2 XML 최소 파서 (의존성 없이 Contents Key/Size/LastModified) */
export function parseListObjectsV2(xml: string): ListObjectEntry[] {
  const out: ListObjectEntry[] = [];
  const re =
    /<Contents>[\s\S]*?<Key>([^<]*)<\/Key>[\s\S]*?<Size>(\d+)<\/Size>(?:[\s\S]*?<LastModified>([^<]*)<\/LastModified>)?[\s\S]*?<\/Contents>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) {
    const key = decodeXml(m[1] ?? '');
    const size = Number(m[2] ?? 0);
    const lm = m[3] ? Date.parse(m[3]) : undefined;
    out.push({
      key,
      size,
      lastModifiedMs: lm != null && !Number.isNaN(lm) ? lm : undefined,
    });
  }
  return out;
}

function decodeXml(s: string): string {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

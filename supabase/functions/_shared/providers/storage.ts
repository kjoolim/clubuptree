/**
 * StorageProvider — R2 / MinIO / 메모리 (03 §4, ADR-02, T-070).
 * 시크릿 값은 코드에 넣지 않는다. Edge secrets / 환경 변수 이름만 사용.
 */
import { createMemoryStorage } from './memoryStorage.ts';
import { createS3CompatibleProvider } from './s3Compatible.ts';

export type StorageVariant = 'orig' | 'lg' | 'th';

export type SignedUrlMethod = 'PUT' | 'GET';

export type SignUrlInput = {
  key: string;
  method: SignedUrlMethod;
  /** 초 단위. 업로드 기본 600(10분), 읽기 기본 3600(1시간) */
  expiresInSec: number;
  contentType?: string;
};

export type SignedUrl = {
  url: string;
  method: SignedUrlMethod;
  headers: Record<string, string>;
  expiresAtMs: number;
};

export type HeadObjectResult = {
  exists: boolean;
  contentLength?: number;
  contentType?: string;
  etag?: string;
};

export type ListObjectEntry = {
  key: string;
  size: number;
  lastModifiedMs?: number;
};

export type GetRangeResult = {
  bytes: Uint8Array;
  contentType?: string;
};

/** 스토리지 공급자 인터페이스 — 테스트에서는 가짜 구현을 주입 */
export interface StorageProvider {
  readonly name: 'r2' | 'minio' | 'memory';
  signUrl(input: SignUrlInput): Promise<SignedUrl>;
  headObject(key: string): Promise<HeadObjectResult>;
  deleteObject(key: string): Promise<void>;
  listObjects(prefix: string, maxKeys?: number): Promise<ListObjectEntry[]>;
  /** complete 매직 바이트용 — range 0..n (포함) */
  getObjectRange(key: string, start: number, endInclusive: number): Promise<GetRangeResult>;
}

export type S3CompatibleConfig = {
  name: 'r2' | 'minio';
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** path-style (MinIO 기본) vs virtual-hosted (R2) */
  forcePathStyle?: boolean;
};

export type StorageEnv = {
  get(key: string): string | undefined;
};

const DEFAULT_UPLOAD_TTL = 600;
const DEFAULT_READ_TTL = 3600;

export function defaultUploadTtlSec(): number {
  return DEFAULT_UPLOAD_TTL;
}

export function defaultReadTtlSec(): number {
  return DEFAULT_READ_TTL;
}

/**
 * 환경 변수로 공급자 선택.
 * 이름만: STORAGE_PROVIDER, R2_*, MINIO_* (값은 로그·커밋 금지).
 */
export function createStorageProviderFromEnv(
  env: StorageEnv = Deno.env,
): StorageProvider {
  const kind = (env.get('STORAGE_PROVIDER') ?? 'r2').toLowerCase();
  if (kind === 'memory') {
    return createMemoryStorage();
  }
  if (kind === 'minio') {
    return createS3CompatibleProvider({
      name: 'minio',
      endpoint: required(env, 'MINIO_ENDPOINT'),
      region: env.get('MINIO_REGION') ?? 'us-east-1',
      bucket: required(env, 'MINIO_BUCKET'),
      accessKeyId: required(env, 'MINIO_ACCESS_KEY_ID'),
      secretAccessKey: required(env, 'MINIO_SECRET_ACCESS_KEY'),
      forcePathStyle: true,
    });
  }
  // R2 시크릿이 없으면 개발용 memory로 부팅 (T-072). 프로덕션은 STORAGE_PROVIDER=r2 + R2_* 필수.
  if (!env.get('R2_ENDPOINT') || !env.get('R2_BUCKET') || !env.get('R2_ACCESS_KEY_ID') ||
    !env.get('R2_SECRET_ACCESS_KEY')) {
    return createMemoryStorage();
  }
  return createS3CompatibleProvider({
    name: 'r2',
    endpoint: required(env, 'R2_ENDPOINT'),
    region: env.get('R2_REGION') ?? 'auto',
    bucket: required(env, 'R2_BUCKET'),
    accessKeyId: required(env, 'R2_ACCESS_KEY_ID'),
    secretAccessKey: required(env, 'R2_SECRET_ACCESS_KEY'),
    forcePathStyle: false,
  });
}

function required(env: StorageEnv, key: string): string {
  const v = env.get(key);
  if (!v) throw new Error(`missing env ${key}`);
  return v;
}

export { createMemoryStorage, createS3CompatibleProvider };

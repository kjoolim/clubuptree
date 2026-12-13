/**
 * T-070 StorageProvider Deno 테스트 — 메모리 구현·환경 팩토리·List XML 파서.
 * 실제 R2/MinIO 네트워크 호출은 staging 스모크에서만.
 */
import {
  assertEquals,
  assertRejects,
  assertStringIncludes,
} from 'https://deno.land/std@0.224.0/assert/mod.ts';

import { createMemoryStorage } from './memoryStorage.ts';
import { parseListObjectsV2 } from './s3Compatible.ts';
import {
  createStorageProviderFromEnv,
  createS3CompatibleProvider,
  defaultReadTtlSec,
  defaultUploadTtlSec,
} from './storage.ts';

Deno.test('메모리 StorageProvider: put·head·range·list·delete·sign', async () => {
  const store = createMemoryStorage();
  const key = 'clubs/c/albums/a/m/orig.jpg';
  const body = Uint8Array.of(0xff, 0xd8, 0xff, 0x4a, 0x50, 0x45, 0x47);
  store.putObject(key, body, 'image/jpeg');

  const head = await store.headObject(key);
  assertEquals(head.exists, true);
  assertEquals(head.contentLength, body.byteLength);
  assertEquals(head.contentType, 'image/jpeg');

  const range = await store.getObjectRange(key, 0, 2);
  assertEquals([...range.bytes], [0xff, 0xd8, 0xff]);

  const listed = await store.listObjects('clubs/c/');
  assertEquals(listed.length, 1);
  assertEquals(listed[0]?.key, key);

  const signed = await store.signUrl({
    key,
    method: 'PUT',
    expiresInSec: defaultUploadTtlSec(),
    contentType: 'image/jpeg',
  });
  assertEquals(signed.method, 'PUT');
  assertStringIncludes(signed.url, 'memory://');
  assertEquals(signed.headers['Content-Type'], 'image/jpeg');
  assertEquals(defaultReadTtlSec(), 3600);
  assertEquals(defaultUploadTtlSec(), 600);

  await store.deleteObject(key);
  assertEquals((await store.headObject(key)).exists, false);
  assertEquals(store.size(), 0);
});

Deno.test('createStorageProviderFromEnv(memory)', () => {
  const env = {
    get(k: string) {
      if (k === 'STORAGE_PROVIDER') return 'memory';
      return undefined;
    },
  };
  const p = createStorageProviderFromEnv(env);
  assertEquals(p.name, 'memory');
});

Deno.test('createStorageProviderFromEnv(r2)는 R2_* 이름 필요', () => {
  const env = {
    get(k: string) {
      if (k === 'STORAGE_PROVIDER') return 'r2';
      return undefined;
    },
  };
  try {
    createStorageProviderFromEnv(env);
    throw new Error('should throw');
  } catch (e) {
    assertStringIncludes(String(e), 'R2_ENDPOINT');
  }
});

Deno.test('createStorageProviderFromEnv(minio) path-style 설정', () => {
  const map: Record<string, string> = {
    STORAGE_PROVIDER: 'minio',
    MINIO_ENDPOINT: 'http://127.0.0.1:9000',
    MINIO_BUCKET: 'media-private',
    MINIO_ACCESS_KEY_ID: 'minio',
    MINIO_SECRET_ACCESS_KEY: 'minio-secret',
  };
  const p = createStorageProviderFromEnv({ get: (k) => map[k] });
  assertEquals(p.name, 'minio');
});

Deno.test('S3 호환 signUrl이 SigV4 쿼리를 붙인다 (네트워크 없음)', async () => {
  const p = createS3CompatibleProvider({
    name: 'r2',
    endpoint: 'https://example.r2.cloudflarestorage.com',
    region: 'auto',
    bucket: 'media-private',
    accessKeyId: 'AKIA_TEST',
    secretAccessKey: 'secret_test_value',
    forcePathStyle: false,
  });
  const signed = await p.signUrl({
    key: 'clubs/c/albums/a/m/th.webp',
    method: 'GET',
    expiresInSec: 3600,
  });
  assertStringIncludes(signed.url, 'media-private.example.r2.cloudflarestorage.com');
  assertStringIncludes(signed.url, 'X-Amz-Algorithm');
  assertStringIncludes(signed.url, 'X-Amz-Credential');
  assertStringIncludes(signed.url, 'X-Amz-Signature');
});

Deno.test('parseListObjectsV2', () => {
  const xml = `<?xml version="1.0"?>
<ListBucketResult>
  <Contents>
    <Key>clubs/a/x.jpg</Key>
    <Size>12</Size>
    <LastModified>2026-01-02T03:04:05.000Z</LastModified>
  </Contents>
  <Contents>
    <Key>clubs/a/y.jpg</Key>
    <Size>34</Size>
  </Contents>
</ListBucketResult>`;
  const rows = parseListObjectsV2(xml);
  assertEquals(rows.length, 2);
  assertEquals(rows[0]?.key, 'clubs/a/x.jpg');
  assertEquals(rows[0]?.size, 12);
  assertEquals(rows[1]?.size, 34);
});

Deno.test('메모리 getObjectRange 없는 키는 거부', async () => {
  const store = createMemoryStorage();
  await assertRejects(() => store.getObjectRange('missing', 0, 1));
});

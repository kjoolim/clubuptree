import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';

import { shouldTrustClaimedUploadBytes } from './trustClaimed.ts';

Deno.test('shouldTrustClaimedUploadBytes: STORAGE_PROVIDER=memory + memory storage만 true', () => {
  assertEquals(
    shouldTrustClaimedUploadBytes(
      { get: (k) => (k === 'STORAGE_PROVIDER' ? 'memory' : undefined) },
      { name: 'memory' },
    ),
    true,
  );
});

Deno.test('shouldTrustClaimedUploadBytes: r2·minio·미설정은 false', () => {
  for (const kind of ['r2', 'minio', '', undefined] as const) {
    const ok = shouldTrustClaimedUploadBytes(
      { get: (k) => (k === 'STORAGE_PROVIDER' ? kind : undefined) },
      { name: 'memory' },
    );
    assertEquals(ok, false);
  }
  assertEquals(
    shouldTrustClaimedUploadBytes(
      { get: (k) => (k === 'STORAGE_PROVIDER' ? 'memory' : undefined) },
      { name: 'r2' },
    ),
    false,
  );
  assertEquals(
    shouldTrustClaimedUploadBytes(
      { get: (k) => (k === 'STORAGE_PROVIDER' ? 'memory' : undefined) },
      { name: 'minio' },
    ),
    false,
  );
});

Deno.test('shouldTrustClaimedUploadBytes: R2 폴백 memory(STORAGE_PROVIDER=r2)는 false', () => {
  // createStorageProviderFromEnv가 R2_* 없을 때 memory를 돌려줘도 env kind는 r2
  assertEquals(
    shouldTrustClaimedUploadBytes(
      { get: (k) => (k === 'STORAGE_PROVIDER' ? 'r2' : undefined) },
      { name: 'memory' },
    ),
    false,
  );
});

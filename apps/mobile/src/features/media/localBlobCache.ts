/**
 * memory:// 개발 모드에서 Edge가 객체를 보관하지 못할 때,
 * 이번 세션에 올린 미리보기를 media_id → object URL 로 잠깐 보관한다 (T-072).
 */
const cache = new Map<string, string>();

export function rememberMediaBlob(mediaId: string, blob: Blob): string {
  const prev = cache.get(mediaId);
  if (prev) URL.revokeObjectURL(prev);
  const url = URL.createObjectURL(blob);
  cache.set(mediaId, url);
  return url;
}

export function peekMediaBlobUrl(mediaId: string): string | null {
  return cache.get(mediaId) ?? null;
}

export function forgetMediaBlob(mediaId: string): void {
  const prev = cache.get(mediaId);
  if (prev) URL.revokeObjectURL(prev);
  cache.delete(mediaId);
}

export function clearMediaBlobCache(): void {
  for (const url of cache.values()) URL.revokeObjectURL(url);
  cache.clear();
}

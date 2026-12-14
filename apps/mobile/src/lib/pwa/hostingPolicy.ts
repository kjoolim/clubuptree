/**
 * T-093 / 03 §15.6 — 호스트 중립 SPA·캐시 정책.
 * 도메인·리전·요금제 등 결정 대기 값은 여기·설정 파일에 넣지 않는다.
 */

export type CacheRule = {
  /** 경로 패턴 (호스트 문법으로 옮길 때 와일드카드만 맞춤) */
  path: string;
  cacheControl: string;
  contentType?: string;
};

export const SPA_FALLBACK = '/index.html' as const;

/** 정적 파일은 rewrite 대상에서 제외(호스트가 실제 파일을 우선). */
export const SPA_REWRITE_EXCLUDE = ['sw.js', 'manifest.json', '_expo', 'assets'] as const;

export const CACHE_RULES: readonly CacheRule[] = [
  {
    path: '/sw.js',
    cacheControl: 'no-cache, max-age=0',
    contentType: 'application/javascript; charset=utf-8',
  },
  {
    path: '/index.html',
    cacheControl: 'no-cache',
  },
  {
    path: '/',
    cacheControl: 'no-cache',
  },
  {
    path: '/manifest.json',
    cacheControl: 'no-cache',
    contentType: 'application/manifest+json',
  },
  {
    path: '/_expo/static/*',
    cacheControl: 'public, max-age=31536000, immutable',
  },
  {
    path: '/assets/*',
    cacheControl: 'public, max-age=31536000, immutable',
  },
] as const;

export const SECURITY_HEADERS = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
] as const;

export function findCacheRule(path: string): CacheRule | undefined {
  return CACHE_RULES.find((r) => r.path === path);
}

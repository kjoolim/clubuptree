import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  CACHE_RULES,
  SECURITY_HEADERS,
  SPA_FALLBACK,
  findCacheRule,
} from '../hostingPolicy';

const mobileRoot = resolve(__dirname, '../../../../');

function read(rel: string): string {
  return readFileSync(resolve(mobileRoot, rel), 'utf8');
}

describe('hostingPolicy (T-093 SPA·캐시)', () => {
  it('SW는 no-cache, 해시 자산은 immutable, HTML·manifest는 no-cache', () => {
    expect(findCacheRule('/sw.js')?.cacheControl).toBe('no-cache, max-age=0');
    expect(findCacheRule('/index.html')?.cacheControl).toBe('no-cache');
    expect(findCacheRule('/')?.cacheControl).toBe('no-cache');
    expect(findCacheRule('/manifest.json')?.cacheControl).toBe('no-cache');
    expect(findCacheRule('/_expo/static/*')?.cacheControl).toContain('immutable');
    expect(findCacheRule('/assets/*')?.cacheControl).toContain('immutable');
  });

  it('vercel.json이 SPA rewrite와 캐시 헤더를 담는다', () => {
    const vercel = JSON.parse(read('vercel.json')) as {
      rewrites: { source: string; destination: string }[];
      headers: { source: string; headers: { key: string; value: string }[] }[];
    };
    expect(vercel.rewrites.some((r) => r.destination === SPA_FALLBACK)).toBe(true);

    for (const rule of CACHE_RULES) {
      const source =
        rule.path === '/_expo/static/*'
          ? '/_expo/static/(.*)'
          : rule.path === '/assets/*'
            ? '/assets/(.*)'
            : rule.path;
      const entry = vercel.headers.find((h) => h.source === source);
      expect(entry).toBeTruthy();
      const cache = entry!.headers.find((h) => h.key === 'Cache-Control');
      expect(cache?.value).toBe(rule.cacheControl);
      if (rule.contentType) {
        const ct = entry!.headers.find((h) => h.key === 'Content-Type');
        expect(ct?.value).toContain(rule.contentType.split(';')[0]!);
      }
    }

    const global = vercel.headers.find((h) => h.source === '/(.*)');
    expect(global).toBeTruthy();
    for (const sec of SECURITY_HEADERS) {
      expect(global!.headers.some((h) => h.key === sec.key && h.value === sec.value)).toBe(true);
    }
  });

  it('public/_headers가 Cloudflare/Netlify용 캐시 규칙을 담는다', () => {
    const headers = read('public/_headers');
    expect(headers).toContain('/sw.js');
    expect(headers).toContain('Cache-Control: no-cache, max-age=0');
    expect(headers).toContain('/index.html');
    expect(headers).toContain('Cache-Control: no-cache');
    expect(headers).toContain('/_expo/static/*');
    expect(headers).toContain('immutable');
    expect(headers).toContain('/assets/*');
    expect(headers).toContain('X-Content-Type-Options: nosniff');
  });

  it('public/_redirects가 SPA 200 폴백을 담는다', () => {
    const redirects = read('public/_redirects');
    expect(redirects).toMatch(/\/\*\s+\/index\.html\s+200/);
  });

  it('firebase.json이 SPA rewrite와 캐시 헤더를 담는다', () => {
    const firebase = JSON.parse(read('firebase.json')) as {
      hosting: {
        rewrites: { source: string; destination: string }[];
        headers: { source: string; headers: { key: string; value: string }[] }[];
      };
    };
    expect(firebase.hosting.rewrites.some((r) => r.destination === SPA_FALLBACK)).toBe(true);
    const sw = firebase.hosting.headers.find((h) => h.source === '/sw.js');
    expect(sw?.headers.some((h) => h.key === 'Cache-Control' && h.value.includes('no-cache'))).toBe(
      true,
    );
    const hashed = firebase.hosting.headers.find((h) => h.source.includes('_expo/static'));
    expect(
      hashed?.headers.some((h) => h.key === 'Cache-Control' && h.value.includes('immutable')),
    ).toBe(true);
  });
});

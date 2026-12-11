import type { AuthProviderId } from './types';

const ALL: readonly AuthProviderId[] = ['kakao', 'google', 'apple', 'email'];
export const DEFAULT_AUTH_PROVIDERS: readonly AuthProviderId[] = ['kakao', 'email'];

/**
 * 설정된 로그인 수단만 버튼을 보인다 (FR-A00, 03 §5.1a). `EXPO_PUBLIC_AUTH_PROVIDERS=kakao,email`(기본).
 * Google은 콘솔·Supabase 설정 후 `google`을 추가한다. 예전 `EXPO_PUBLIC_APPLE_AUTH=1`도 Apple로 본다.
 */
export function parseAuthProviders(raw: string | undefined, appleFlag?: string): AuthProviderId[] {
  const listed = (raw ?? '')
    .split(',')
    .map((v) => v.trim().toLowerCase())
    .filter((v): v is AuthProviderId => (ALL as readonly string[]).includes(v));
  const base = listed.length > 0 ? listed : [...DEFAULT_AUTH_PROVIDERS];
  if (appleFlag === '1' && !base.includes('apple')) base.push('apple');
  return ALL.filter((p) => base.includes(p));
}

export function getAuthProviders(): AuthProviderId[] {
  return parseAuthProviders(
    process.env.EXPO_PUBLIC_AUTH_PROVIDERS,
    process.env.EXPO_PUBLIC_APPLE_AUTH,
  );
}

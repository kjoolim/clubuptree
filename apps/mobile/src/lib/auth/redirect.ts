import * as Linking from 'expo-linking';
import { Platform } from 'react-native';

import { getSiteUrl } from '../env';
import { isSafeAppPath } from './isSafeAppPath';

export { isSafeAppPath } from './isSafeAppPath';

const RETURN_TO_KEY = 'clubuptree:auth:returnTo';

/** 카카오 OIDC 콜백 (03 §5.1). Supabase 콜백이 아니므로 supabase-js URL 감지에서 뺀다 */
export const KAKAO_CALLBACK_PATH = '/auth/kakao';

export function getOAuthRedirectTo(): string {
  if (Platform.OS === 'web') {
    return `${getSiteUrl()}/login`;
  }
  return Linking.createURL('login');
}

export function rememberReturnTo(path: string | null | undefined) {
  if (typeof sessionStorage === 'undefined') return;
  if (!path || path === '/login' || path === '/onboarding' || !isSafeAppPath(path)) {
    sessionStorage.removeItem(RETURN_TO_KEY);
    return;
  }
  sessionStorage.setItem(RETURN_TO_KEY, path);
}

export function peekReturnTo(): string | null {
  if (typeof sessionStorage === 'undefined') return null;
  const value = sessionStorage.getItem(RETURN_TO_KEY);
  return value && isSafeAppPath(value) ? value : null;
}

export function clearReturnTo() {
  if (typeof sessionStorage === 'undefined') return;
  sessionStorage.removeItem(RETURN_TO_KEY);
}

/** fallback 기본은 index(`/`) — 클럽 hydrate 후 홈/시작으로 보낸다 */
export function consumeReturnTo(fallback = '/'): string {
  const value = peekReturnTo();
  clearReturnTo();
  return value ?? fallback;
}

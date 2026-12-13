import * as Linking from 'expo-linking';
import { Platform } from 'react-native';

import { getSiteUrl } from '../env';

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
  if (!path || path === '/login' || path === '/onboarding') {
    sessionStorage.removeItem(RETURN_TO_KEY);
    return;
  }
  sessionStorage.setItem(RETURN_TO_KEY, path);
}

/** fallback 기본은 index(`/`) — 클럽 hydrate 후 홈/시작으로 보낸다 */
export function consumeReturnTo(fallback = '/'): string {
  if (typeof sessionStorage === 'undefined') return fallback;
  const value = sessionStorage.getItem(RETURN_TO_KEY);
  sessionStorage.removeItem(RETURN_TO_KEY);
  return value && value.startsWith('/') ? value : fallback;
}

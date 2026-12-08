import * as Linking from 'expo-linking';
import { Platform } from 'react-native';

const RETURN_TO_KEY = 'clubuptree:auth:returnTo';

export function getOAuthRedirectTo(): string {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    return `${window.location.origin}/login`;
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

export function consumeReturnTo(fallback = '/start'): string {
  if (typeof sessionStorage === 'undefined') return fallback;
  const value = sessionStorage.getItem(RETURN_TO_KEY);
  sessionStorage.removeItem(RETURN_TO_KEY);
  return value && value.startsWith('/') ? value : fallback;
}

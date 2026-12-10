import type { KakaoRedirectAdapter } from './kakaoRedirect.native';

const PENDING_KEY = 'clubuptree:auth:kakaoPending';

/** state·nonce는 같은 탭에서만 쓰도록 sessionStorage에 둔다. */
export const kakaoRedirect: KakaoRedirectAdapter = {
  supported: true,
  origin() {
    if (typeof window === 'undefined' || !window.location?.origin) return null;
    return window.location.origin;
  },
  savePending(value) {
    if (typeof sessionStorage === 'undefined') return;
    sessionStorage.setItem(PENDING_KEY, value);
  },
  takePending() {
    if (typeof sessionStorage === 'undefined') return null;
    const value = sessionStorage.getItem(PENDING_KEY);
    sessionStorage.removeItem(PENDING_KEY);
    return value;
  },
  open(url) {
    if (typeof window === 'undefined') return;
    window.location.assign(url);
  },
};

export type { KakaoRedirectAdapter };

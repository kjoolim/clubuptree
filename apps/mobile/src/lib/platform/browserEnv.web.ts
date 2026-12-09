import { kakaoOpenExternalUrl, parseBrowserContext, type BrowserContext } from './browserContext';

function readStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  if (nav.standalone === true) return true;
  return typeof window.matchMedia === 'function'
    ? window.matchMedia('(display-mode: standalone)').matches
    : false;
}

export function getBrowserContext(): BrowserContext {
  if (typeof navigator === 'undefined') {
    return { kakaoInApp: false, ios: false, standalone: false };
  }
  return parseBrowserContext({
    userAgent: navigator.userAgent ?? '',
    standalone: readStandalone(),
    maxTouchPoints: navigator.maxTouchPoints,
  });
}

/** Must only run from a user tap — repeated automatic scheme calls violate Kakao's policy. */
export function openInExternalBrowser(): void {
  if (typeof window === 'undefined') return;
  window.location.href = kakaoOpenExternalUrl(window.location.href);
}

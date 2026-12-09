import type { BrowserContext } from './browserContext';

/** Native app: no in-app browser or home-screen install concerns. */
export function getBrowserContext(): BrowserContext {
  return { kakaoInApp: false, ios: false, standalone: true };
}

export function openInExternalBrowser(): void {}

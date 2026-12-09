/**
 * Browser detection for FR-A17 / FLOW-16 (SCR-508·509). Pure functions — inputs are injected so
 * tests don't depend on navigator. Runtime reads live in browserEnv.web.ts.
 */

export type BrowserContext = {
  kakaoInApp: boolean;
  ios: boolean;
  /** Opened from the home-screen icon (display-mode: standalone or iOS navigator.standalone). */
  standalone: boolean;
};

export type BrowserSignals = {
  userAgent: string;
  standalone: boolean;
  /** navigator.maxTouchPoints — iPadOS reports a Mac UA but has touch points. */
  maxTouchPoints?: number;
};

export function parseBrowserContext({
  userAgent,
  standalone,
  maxTouchPoints = 0,
}: BrowserSignals): BrowserContext {
  const kakaoInApp = /KAKAOTALK/i.test(userAgent);
  const ios =
    /iPhone|iPad|iPod/i.test(userAgent) || (/Macintosh/i.test(userAgent) && maxTouchPoints > 1);
  return { kakaoInApp, ios, standalone };
}

/** KakaoTalk's scheme that hands the URL to the system browser (Safari / Chrome). */
export function kakaoOpenExternalUrl(url: string): string {
  return `kakaotalk://web/openExternal?url=${encodeURIComponent(url)}`;
}

export type PushEntry = 'toggle' | 'iosInstall' | 'openExternal';

/**
 * Which push entry point SCR-508 should show.
 * - Kakao in-app: no service worker / push → send to the external browser first (FLOW-16).
 * - iPhone not opened from home screen: Safari has no web push → show the install guide.
 */
export function pushEntryFor(ctx: BrowserContext): PushEntry {
  if (ctx.kakaoInApp) return 'openExternal';
  if (ctx.ios && !ctx.standalone) return 'iosInstall';
  return 'toggle';
}

/**
 * 브라우저·인앱 감지 (FR-A17 / FLOW-16 / SCR-508·509).
 * 순수 함수 — navigator는 주입. 런타임 읽기는 apps/mobile browserEnv.*.ts.
 */

export type BrowserContext = {
  kakaoInApp: boolean;
  ios: boolean;
  /** 홈 화면 아이콘으로 연 경우 (display-mode: standalone 또는 iOS navigator.standalone). */
  standalone: boolean;
};

export type BrowserSignals = {
  userAgent: string;
  standalone: boolean;
  /** navigator.maxTouchPoints — iPadOS는 Mac UA인데 터치 포인트가 있다. */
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

/** 카카오톡이 시스템 브라우저(Safari/Chrome)로 URL을 넘기는 스킴. */
export function kakaoOpenExternalUrl(url: string): string {
  return `kakaotalk://web/openExternal?url=${encodeURIComponent(url)}`;
}

export type PushEntry = 'toggle' | 'iosInstall' | 'openExternal';

/**
 * SCR-508 알림 설정 진입점.
 * - 카톡 인앱: SW/푸시 불가 → 외부 브라우저 안내가 먼저 (FLOW-16).
 * - 홈 화면 미추가 iPhone: 웹 푸시 불가 → 설치 안내.
 */
export function pushEntryFor(ctx: BrowserContext): PushEntry {
  if (ctx.kakaoInApp) return 'openExternal';
  if (ctx.ios && !ctx.standalone) return 'iosInstall';
  return 'toggle';
}

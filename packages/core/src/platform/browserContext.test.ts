import { describe, expect, it } from 'vitest';

import { kakaoOpenExternalUrl, parseBrowserContext, pushEntryFor } from './browserContext.js';

const UA = {
  kakaoIos:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 25.6.0',
  kakaoAndroid:
    'Mozilla/5.0 (Linux; Android 15; SM-S928N Build/AP3A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 KAKAOTALK/25.6.0 (INAPP)',
  /** 대소문자 섞인 변형 */
  kakaoMixed:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 KakaoTalk',
  iosSafari:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
  iosChrome:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
  ipadOs:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15',
  androidChrome:
    'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  androidSamsung:
    'Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-A546B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36',
  desktopChrome:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  lineInApp:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.0.0',
};

describe('parseBrowserContext (FR-A17)', () => {
  it('iOS·Android 카카오톡 인앱 브라우저를 감지한다', () => {
    expect(parseBrowserContext({ userAgent: UA.kakaoIos, standalone: false }).kakaoInApp).toBe(true);
    expect(parseBrowserContext({ userAgent: UA.kakaoAndroid, standalone: false }).kakaoInApp).toBe(
      true,
    );
    expect(parseBrowserContext({ userAgent: UA.kakaoMixed, standalone: false }).kakaoInApp).toBe(true);
    expect(parseBrowserContext({ userAgent: UA.iosSafari, standalone: false }).kakaoInApp).toBe(false);
    expect(parseBrowserContext({ userAgent: UA.lineInApp, standalone: false }).kakaoInApp).toBe(false);
  });

  it('iPhone·iOS Chrome·터치되는 iPadOS(Mac UA)를 iOS로 본다', () => {
    expect(parseBrowserContext({ userAgent: UA.iosSafari, standalone: false }).ios).toBe(true);
    expect(parseBrowserContext({ userAgent: UA.iosChrome, standalone: false }).ios).toBe(true);
    expect(parseBrowserContext({ userAgent: UA.ipadOs, standalone: false, maxTouchPoints: 5 }).ios).toBe(
      true,
    );
    expect(parseBrowserContext({ userAgent: UA.ipadOs, standalone: false, maxTouchPoints: 0 }).ios).toBe(
      false,
    );
    expect(parseBrowserContext({ userAgent: UA.androidChrome, standalone: false }).ios).toBe(false);
    expect(parseBrowserContext({ userAgent: UA.desktopChrome, standalone: false }).ios).toBe(false);
  });

  it('standalone 신호를 그대로 넘긴다', () => {
    expect(parseBrowserContext({ userAgent: UA.iosSafari, standalone: true }).standalone).toBe(true);
    expect(parseBrowserContext({ userAgent: UA.androidChrome, standalone: false }).standalone).toBe(
      false,
    );
  });

  it('삼성 인터넷·데스크톱은 카톡·iOS가 아니다', () => {
    const samsung = parseBrowserContext({ userAgent: UA.androidSamsung, standalone: false });
    expect(samsung.kakaoInApp).toBe(false);
    expect(samsung.ios).toBe(false);
    const desk = parseBrowserContext({ userAgent: UA.desktopChrome, standalone: false });
    expect(desk.kakaoInApp).toBe(false);
    expect(desk.ios).toBe(false);
  });
});

describe('pushEntryFor (FLOW-16)', () => {
  it('카카오톡 인앱이면 외부 브라우저 안내가 먼저다', () => {
    expect(pushEntryFor(parseBrowserContext({ userAgent: UA.kakaoIos, standalone: false }))).toBe(
      'openExternal',
    );
    expect(pushEntryFor(parseBrowserContext({ userAgent: UA.kakaoAndroid, standalone: false }))).toBe(
      'openExternal',
    );
  });

  it('홈 화면에 추가하지 않은 iPhone Safari는 설치 안내를 보여준다', () => {
    expect(pushEntryFor(parseBrowserContext({ userAgent: UA.iosSafari, standalone: false }))).toBe(
      'iosInstall',
    );
  });

  it('홈 화면 아이콘으로 연 iPhone과 Android Chrome은 알림 토글을 보여준다', () => {
    expect(pushEntryFor(parseBrowserContext({ userAgent: UA.iosSafari, standalone: true }))).toBe(
      'toggle',
    );
    expect(pushEntryFor(parseBrowserContext({ userAgent: UA.androidChrome, standalone: false }))).toBe(
      'toggle',
    );
  });
});

describe('kakaoOpenExternalUrl', () => {
  it('현재 주소를 인코딩해 카카오톡 외부 열기 스킴으로 만든다', () => {
    expect(kakaoOpenExternalUrl('https://clubuptree.vercel.app/invite/AB12?x=1')).toBe(
      'kakaotalk://web/openExternal?url=https%3A%2F%2Fclubuptree.vercel.app%2Finvite%2FAB12%3Fx%3D1',
    );
  });
});

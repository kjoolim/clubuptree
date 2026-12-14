import { describe, expect, it } from 'vitest';

import { parseBrowserContext } from './browserContext.js';
import {
  EMPTY_INSTALL_PROMPT_STATE,
  INSTALL_PROMPT_DISMISS_MS,
  INSTALL_PROMPT_INTERVAL_MS,
  installPromptKind,
  markFirstRsvp,
  markInstallPromptDismissed,
  markInstallPromptShown,
  shouldShowInstallPrompt,
} from './installPromptPolicy.js';

const DAY = 24 * 60 * 60 * 1000;
const NOW = 1_700_000_000_000;

const iosUa =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 Version/18.5 Mobile/15E148 Safari/604.1';
const androidUa =
  'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36';
const kakaoUa =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 KAKAOTALK 25.6.0';

describe('installPromptKind (SCR-508)', () => {
  it('카톡 인앱이면 설치 안내를 숨긴다', () => {
    const ctx = parseBrowserContext({ userAgent: kakaoUa, standalone: false });
    expect(
      installPromptKind({ ...ctx, androidInstallable: true, pushSubscribed: false }),
    ).toBe('none');
  });

  it('홈 화면 미추가 iPhone은 ios 안내', () => {
    const ctx = parseBrowserContext({ userAgent: iosUa, standalone: false });
    expect(
      installPromptKind({ ...ctx, androidInstallable: false, pushSubscribed: false }),
    ).toBe('ios');
  });

  it('Android + beforeinstallprompt면 android 설치 버튼', () => {
    const ctx = parseBrowserContext({ userAgent: androidUa, standalone: false });
    expect(
      installPromptKind({ ...ctx, androidInstallable: true, pushSubscribed: false }),
    ).toBe('android');
  });

  it('이미 standalone이면 알림 유도(미구독) 또는 none(구독)', () => {
    const ios = parseBrowserContext({ userAgent: iosUa, standalone: true });
    expect(
      installPromptKind({ ...ios, androidInstallable: false, pushSubscribed: false }),
    ).toBe('notify');
    expect(
      installPromptKind({ ...ios, androidInstallable: false, pushSubscribed: true }),
    ).toBe('none');
  });

  it('Android 설치 이벤트 없고 미구독이면 알림 유도', () => {
    const ctx = parseBrowserContext({ userAgent: androidUa, standalone: false });
    expect(
      installPromptKind({ ...ctx, androidInstallable: false, pushSubscribed: false }),
    ).toBe('notify');
  });
});

describe('shouldShowInstallPrompt 노출 빈도 (FR-A17)', () => {
  const kind = 'ios' as const;

  it('첫 참석 응답 전이면 안 보여 준다', () => {
    expect(
      shouldShowInstallPrompt({ now: NOW, state: EMPTY_INSTALL_PROMPT_STATE, kind }),
    ).toBe(false);
  });

  it('첫 참석 응답 직후 1회 보여 준다', () => {
    const state = markFirstRsvp(EMPTY_INSTALL_PROMPT_STATE, NOW);
    expect(shouldShowInstallPrompt({ now: NOW, state, kind })).toBe(true);
  });

  it('보여 준 뒤 7일 전에는 다시 안 보여 준다', () => {
    let state = markFirstRsvp(EMPTY_INSTALL_PROMPT_STATE, NOW);
    state = markInstallPromptShown(state, NOW);
    expect(
      shouldShowInstallPrompt({ now: NOW + INSTALL_PROMPT_INTERVAL_MS - 1, state, kind }),
    ).toBe(false);
    expect(
      shouldShowInstallPrompt({ now: NOW + INSTALL_PROMPT_INTERVAL_MS, state, kind }),
    ).toBe(true);
  });

  it('[다음에] 후 30일 숨긴다', () => {
    let state = markFirstRsvp(EMPTY_INSTALL_PROMPT_STATE, NOW);
    state = markInstallPromptDismissed(state, NOW);
    expect(
      shouldShowInstallPrompt({ now: NOW + INSTALL_PROMPT_DISMISS_MS - DAY, state, kind }),
    ).toBe(false);
    expect(
      shouldShowInstallPrompt({ now: NOW + INSTALL_PROMPT_DISMISS_MS, state, kind }),
    ).toBe(true);
  });

  it('새 버전 배너가 보이면 겹치지 않게 숨긴다', () => {
    const state = markFirstRsvp(EMPTY_INSTALL_PROMPT_STATE, NOW);
    expect(
      shouldShowInstallPrompt({
        now: NOW,
        state,
        kind,
        updateBannerVisible: true,
      }),
    ).toBe(false);
  });

  it('kind가 none이면 숨긴다', () => {
    const state = markFirstRsvp(EMPTY_INSTALL_PROMPT_STATE, NOW);
    expect(shouldShowInstallPrompt({ now: NOW, state, kind: 'none' })).toBe(false);
  });
});

/**
 * 홈 화면 추가 안내 노출 정책 (FR-A17, FLOW-16, SCR-508).
 * 날짜는 epoch ms. 부수효과 없음.
 */

import type { BrowserContext } from './browserContext.js';

/** 첫 노출 이후 재노출 간격 */
export const INSTALL_PROMPT_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000;

/** [다음에] 후 숨김 기간 */
export const INSTALL_PROMPT_DISMISS_MS = 30 * 24 * 60 * 60 * 1000;

export type InstallPromptKind = 'android' | 'ios' | 'notify' | 'none';

export type InstallPromptState = {
  /** 첫 참석 응답을 보낸 시각. null이면 아직 안내 대상 아님. */
  firstRsvpAt: number | null;
  /** 시트를 마지막으로 띄운 시각 */
  lastShownAt: number | null;
  /** [다음에]로 숨긴 뒤 다시 볼 수 있는 시각 */
  hideUntil: number | null;
};

export type InstallPromptKindInput = BrowserContext & {
  /** Android beforeinstallprompt가 잡혀 설치 버튼을 쓸 수 있는지 */
  androidInstallable: boolean;
  /** 이미 웹 푸시 구독 중이면 알림 켜기 CTA는 숨김 */
  pushSubscribed: boolean;
};

/**
 * 어떤 SCR-508 변형을 보여줄지.
 * 카톡 인앱·이미 설치(단독)·불필요면 none — 설치 안내는 인앱에서 숨김.
 */
export function installPromptKind(input: InstallPromptKindInput): InstallPromptKind {
  if (input.kakaoInApp) return 'none';
  if (input.ios && !input.standalone) return 'ios';
  if (!input.ios && input.androidInstallable && !input.standalone) return 'android';
  // 홈 화면 아이콘으로 연 iPhone·Android(설치 완료/불가) — 알림만 유도
  if (!input.pushSubscribed && (input.standalone || !input.ios)) return 'notify';
  return 'none';
}

export type ShouldShowInstallPromptInput = {
  now: number;
  state: InstallPromptState;
  kind: InstallPromptKind;
  /** 새 버전 배너가 떠 있으면 겹치지 않게 숨김 (#175 AppUpdateBanner) */
  updateBannerVisible?: boolean;
};

/** 첫 참석 응답 직후 1회, 이후 7일 간격, [다음에]면 30일 숨김. */
export function shouldShowInstallPrompt({
  now,
  state,
  kind,
  updateBannerVisible = false,
}: ShouldShowInstallPromptInput): boolean {
  if (kind === 'none') return false;
  if (updateBannerVisible) return false;
  if (state.firstRsvpAt == null) return false;
  if (state.hideUntil != null && now < state.hideUntil) return false;
  if (state.lastShownAt == null) return true;
  return now - state.lastShownAt >= INSTALL_PROMPT_INTERVAL_MS;
}

export function markFirstRsvp(
  state: InstallPromptState,
  now: number,
): InstallPromptState {
  if (state.firstRsvpAt != null) return state;
  return { ...state, firstRsvpAt: now };
}

export function markInstallPromptShown(
  state: InstallPromptState,
  now: number,
): InstallPromptState {
  return { ...state, lastShownAt: now };
}

/** [다음에] — 30일 숨김 + 이번 노출 기록 */
export function markInstallPromptDismissed(
  state: InstallPromptState,
  now: number,
): InstallPromptState {
  return {
    ...state,
    lastShownAt: now,
    hideUntil: now + INSTALL_PROMPT_DISMISS_MS,
  };
}

export const EMPTY_INSTALL_PROMPT_STATE: InstallPromptState = {
  firstRsvpAt: null,
  lastShownAt: null,
  hideUntil: null,
};

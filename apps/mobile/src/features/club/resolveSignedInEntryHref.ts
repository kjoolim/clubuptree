/**
 * 로그인·세션 복원 후 첫 화면 (SCR-001 → SCR-005|/home|/club/switch).
 * 클럽 0 → 시작, 1 → 홈, 2개 이상 → 클럽 선택(SCR-005a). activeClubId가 있어도 2개면 선택.
 * 같은 세션에서 이미 골랐으면(entryChoiceDone) 다시 묻지 않는다.
 * 초대·일정 공유·알림·returnTo 경로는 분기 없이 홈(호출 쪽이 그 화면으로 보냄).
 */

import { isSafeAppPath } from '../../lib/auth/isSafeAppPath';

/** 초대·일정 공유·알림 — `/e/`와 `/event/`가 서로 startsWith로 겹치지 않게 경로 세그먼트로 판정 */
const DEEP_LINK_RE = /^\/(i|invite|e|event|notifications)(\/|$)/;

export function isClubSwitchBypassPath(path: string | null | undefined): boolean {
  if (!isSafeAppPath(path)) return false;
  return DEEP_LINK_RE.test(path);
}

export function resolveSignedInEntryHref(input: {
  clubCount: number;
  activeClubId: string | null;
  /** 이 세션에서 이미 클럽을 골랐거나 1개 이하로 자동 진입함 */
  entryChoiceDone?: boolean;
  /** 초대·일정·알림·returnTo 등 — 클럽 선택을 건너뜀 */
  bypassPath?: string | null;
}): '/home' | '/club/switch' | '/start' {
  if (input.clubCount <= 0) return '/start';

  if (input.bypassPath && isClubSwitchBypassPath(input.bypassPath)) {
    return '/home';
  }

  if (input.entryChoiceDone) {
    return '/home';
  }

  if (input.clubCount === 1) return '/home';
  return '/club/switch';
}

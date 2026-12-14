/**
 * 소개 사이트 → 웹앱 로그인 intent (T-080a, WEB-01).
 * `app…/login?intent=create-club|join`
 */

import { isSafeAppPath } from "../../lib/auth/isSafeAppPath";

export type LoginIntent = "create-club" | "join";

export function parseLoginIntent(raw: string | string[] | undefined): LoginIntent | null {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value === "create-club" || value === "join") return value;
  return null;
}

/** OAuth·OTP·프로필 설정 뒤에도 이어지도록 returnTo에 넣을 경로 */
export function returnPathForLoginIntent(intent: LoginIntent): string {
  if (intent === "create-club") return "/club/new";
  // rememberReturnTo는 정확히 `/login`만 버리고, 쿼리는 허용한다
  return "/login?intent=join";
}

export type SignedInLoginDestination =
  | { kind: "redirect"; href: string }
  | { kind: "invite" };

/**
 * 세션이 있을 때 /login 목적지 (순수).
 * join은 초대 코드 입력이 로그인 화면에 있어 Redirect 대신 invite.
 * returnTo 읽기/지우기는 호출 쪽이 peek·clear로 한 번만 한다.
 */
export function resolveSignedInLoginDestination(input: {
  intent: LoginIntent | null;
  needsProfileSetup: boolean;
  /** peekReturnTo() 결과. null이면 fallback `/` */
  storedReturnTo: string | null;
}): SignedInLoginDestination {
  const { intent, needsProfileSetup, storedReturnTo } = input;

  if (needsProfileSetup) {
    return { kind: "redirect", href: "/setup-profile" };
  }

  if (intent === "create-club") {
    return { kind: "redirect", href: "/club/new" };
  }

  if (intent === "join") {
    return { kind: "invite" };
  }

  const dest = isSafeAppPath(storedReturnTo) ? storedReturnTo : "/";
  if (dest.startsWith("/login?") && dest.includes("intent=join")) {
    return { kind: "invite" };
  }
  return { kind: "redirect", href: dest };
}

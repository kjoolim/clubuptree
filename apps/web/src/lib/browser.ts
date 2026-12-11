/** 카카오톡 인앱 브라우저 감지 (WEB-02 배너) */
export function isKakaoInApp(userAgent: string): boolean {
  return /KAKAOTALK/i.test(userAgent);
}

/** 카톡 → 외부 브라우저 열기 스킴 */
export function kakaoOpenExternalUrl(url: string): string {
  return `kakaotalk://web/openExternal?url=${encodeURIComponent(url)}`;
}

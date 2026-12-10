/**
 * 카카오 OIDC 리다이렉트 로그인 (03 §5.1). 카카오 Redirect URI는 http(s)만 되므로
 * 2차 네이티브는 카카오 네이티브 SDK로 id_token을 받아 signInWithIdToken을 부른다(03 §15.2).
 */
export type KakaoRedirectAdapter = {
  supported: boolean;
  /** 콜백 주소의 origin. state·nonce가 탭 sessionStorage에 있으므로 지금 열린 origin이어야 한다 */
  origin(): string | null;
  savePending(value: string): void;
  takePending(): string | null;
  open(url: string): void;
};

export const kakaoRedirect: KakaoRedirectAdapter = {
  supported: false,
  origin() {
    return null;
  },
  savePending() {},
  takePending() {
    return null;
  },
  open() {},
};

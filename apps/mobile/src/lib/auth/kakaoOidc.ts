import { linkKakaoIdToken } from '../../features/account/api';
import {
  exchangeKakaoCode,
  KakaoLinkRequiredError,
  requestKakaoAuthorizeUrl,
  signInWithKakaoIdToken,
} from '../../features/auth/api';
import { kakaoRedirect } from '../platform/kakaoRedirect';
import { KAKAO_CALLBACK_PATH } from './redirect';

/** 'link'는 로그인한 계정에 카카오를 연결한다 (FR-A34, 내 정보 '로그인 방법'·SCR-012b) */
export type KakaoMode = 'login' | 'link';

export type KakaoResult =
  | { ok: true; linked: boolean }
  | { ok: false; messageKey: string; linkRequired?: { email: string | null; providers: string[] } };

/**
 * 카카오 로그인 (FR-A00, 03 §5.1).
 * Supabase Kakao 제공자는 account_email을 항상 요청해 비즈 앱이 아니면 KOE205가 나므로
 * 카카오 OIDC를 직접 돌린다: 인가(state·nonce) → Edge `kakao-oidc`로 코드 교환 →
 * `signInWithIdToken({ provider: 'kakao' })`. GoTrue는 sha256(nonce) hex를 id_token의
 * nonce와 비교하므로 카카오에는 해시를, Supabase에는 원래 값을 보낸다.
 */
type Pending = { state: string; nonce: string; redirectUri: string; mode: KakaoMode };

/** 설정값(EXPO_PUBLIC_SITE_URL·Supabase Site URL)이 아니라 지금 열린 origin을 쓴다 */
export function getKakaoRedirectUri(): string {
  const origin = kakaoRedirect.origin();
  if (!origin) throw new Error('KAKAO_LOGIN_UNSUPPORTED');
  return `${origin}${KAKAO_CALLBACK_PATH}`;
}

function base64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function randomToken(): string {
  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  return base64Url(bytes);
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function startKakaoLogin(mode: KakaoMode = 'login'): Promise<void> {
  if (!kakaoRedirect.supported) throw new Error('KAKAO_LOGIN_UNSUPPORTED');
  const pending: Pending = {
    state: randomToken(),
    nonce: randomToken(),
    redirectUri: getKakaoRedirectUri(),
    mode,
  };
  const url = await requestKakaoAuthorizeUrl({
    redirect_uri: pending.redirectUri,
    state: pending.state,
    nonce: await sha256Hex(pending.nonce),
  });
  kakaoRedirect.savePending(JSON.stringify(pending));
  kakaoRedirect.open(url);
}

function readPending(): Pending | null {
  const raw = kakaoRedirect.takePending();
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<Pending>;
    if (
      typeof value.state === 'string' &&
      typeof value.nonce === 'string' &&
      typeof value.redirectUri === 'string'
    ) {
      return {
        state: value.state,
        nonce: value.nonce,
        redirectUri: value.redirectUri,
        mode: value.mode === 'link' ? 'link' : 'login',
      };
    }
  } catch {
    // 손상된 값은 버린다
  }
  return null;
}

export async function completeKakaoLogin(params: {
  code?: string;
  state?: string;
  error?: string;
}): Promise<KakaoResult> {
  const pending = readPending();
  if (params.error) {
    return {
      ok: false,
      messageKey:
        params.error === 'access_denied' ? 'auth.errors.kakaoCancelled' : 'auth.errors.oauthFailed',
    };
  }
  if (!pending || !params.code || !params.state || params.state !== pending.state) {
    return { ok: false, messageKey: 'auth.errors.oauthFailed' };
  }
  const link = pending.mode === 'link';
  try {
    const { idToken } = await exchangeKakaoCode({
      redirect_uri: pending.redirectUri,
      code: params.code,
      ...(link ? { link: true } : {}),
    });
    if (link) await linkKakaoIdToken({ token: idToken, nonce: pending.nonce });
    else await signInWithKakaoIdToken({ token: idToken, nonce: pending.nonce });
    return { ok: true, linked: link };
  } catch (e) {
    if (e instanceof KakaoLinkRequiredError) {
      return {
        ok: false,
        messageKey: 'auth.errors.emailLinkRequired',
        linkRequired: { email: e.email, providers: e.providers },
      };
    }
    return { ok: false, messageKey: link ? 'me.loginMethods.linkFailed' : 'auth.errors.oauthFailed' };
  }
}

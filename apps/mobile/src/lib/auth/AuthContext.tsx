import type { Session, User } from '@supabase/supabase-js';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import { linkGoogle } from '../../features/account/api';
import { ensureProfile, fetchOwnProfile, updateProfile } from '../../features/auth/api';
import { setLocale } from '../i18n';
import { getSupabase } from '../supabase/client';
import { completeKakaoLogin, startKakaoLogin } from './kakaoOidc';
import { getAuthProviders } from './providers';
import { consumeReturnTo, getOAuthRedirectTo, rememberReturnTo } from './redirect';
import type { AuthProviderId, AuthState, Profile, SignInEmailResult } from './types';

type AuthContextValue = AuthState & {
  signInWithOAuth: (provider: AuthProviderId) => Promise<void>;
  /** 로그인한 계정에 수단 연결 (FR-A34). 카카오·Google 페이지로 이동한다 */
  linkProvider: (provider: 'kakao' | 'google') => Promise<void>;
  completeKakaoLogin: typeof completeKakaoLogin;
  requestEmailOtp: (email: string) => Promise<SignInEmailResult>;
  verifyEmailOtp: (email: string, token: string) => Promise<SignInEmailResult>;
  signOut: () => Promise<void>;
  saveProfileSetup: (input: { nickname: string; locale: string }) => Promise<void>;
  refreshProfile: () => Promise<void>;
  rememberReturnTo: typeof rememberReturnTo;
  consumeReturnTo: typeof consumeReturnTo;
  appleEnabled: boolean;
  /** EXPO_PUBLIC_AUTH_PROVIDERS로 켠 수단만 (기본 kakao,email) */
  authProviders: AuthProviderId[];
};

const AuthContext = createContext<AuthContextValue | null>(null);

function isAppleEnabled(): boolean {
  return getAuthProviders().includes('apple');
}

function needsSetup(profile: Profile | null): boolean {
  if (!profile) return true;
  // 자동 채운 기본 닉네임만 있으면 확인 화면으로
  return profile.nickname === '회원';
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);

  const hydrateProfile = useCallback(async (nextUser: User | null) => {
    if (!nextUser) {
      setProfile(null);
      return;
    }
    const ensured = await ensureProfile(nextUser.id);
    setProfile(ensured);
    await setLocale(ensured.locale === 'en' ? 'en' : 'ko');
  }, []);

  useEffect(() => {
    const supabase = getSupabase();
    let mounted = true;

    supabase.auth
      .getSession()
      .then(async ({ data }) => {
        if (!mounted) return;
        setSession(data.session);
        setUser(data.session?.user ?? null);
        try {
          await hydrateProfile(data.session?.user ?? null);
        } finally {
          if (mounted) setReady(true);
        }
      })
      .catch(() => {
        if (mounted) setReady(true);
      });

    const { data: sub } = supabase.auth.onAuthStateChange(async (_event, next) => {
      setSession(next);
      setUser(next?.user ?? null);
      try {
        await hydrateProfile(next?.user ?? null);
      } catch {
        setProfile(null);
      }
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [hydrateProfile]);

  const signInWithOAuth = useCallback(async (provider: AuthProviderId) => {
    if (provider === 'email') return;
    if (provider === 'kakao') {
      // Supabase Kakao 제공자는 account_email을 항상 요청해 KOE205가 나므로 OIDC를 직접 쓴다 (03 §5.1)
      await startKakaoLogin('login');
      return;
    }
    if (provider === 'apple' && !isAppleEnabled()) {
      throw new Error('APPLE_AUTH_DISABLED');
    }
    const supabase = getSupabase();
    const redirectTo = getOAuthRedirectTo();
    // 카카오는 닉네임·사진만 쓴다(03 §5.1). Supabase Kakao 제공자가 account_email을 항상 붙이고
    // scopes는 덧붙이기만 하므로 여기서 scopes를 넘기지 않는다. 이메일 미동의 가입은
    // Supabase Kakao 설정의 email_optional(이메일 없는 사용자 허용)로 받는다.
    const { error } = await supabase.auth.signInWithOAuth({
      provider: provider === 'google' ? 'google' : 'apple',
      options: {
        redirectTo,
        skipBrowserRedirect: false,
      },
    });
    if (error) throw error;
  }, []);

  const linkProvider = useCallback(async (provider: 'kakao' | 'google') => {
    if (provider === 'kakao') await startKakaoLogin('link');
    else await linkGoogle();
  }, []);

  const requestEmailOtp = useCallback(async (email: string): Promise<SignInEmailResult> => {
    const trimmed = email.trim();
    if (!trimmed || !trimmed.includes('@')) {
      return { ok: false, messageKey: 'auth.errors.invalidEmail' };
    }
    const supabase = getSupabase();
    const { error } = await supabase.auth.signInWithOtp({
      email: trimmed,
      options: { shouldCreateUser: true, emailRedirectTo: getOAuthRedirectTo() },
    });
    if (error) return { ok: false, messageKey: 'auth.errors.otpSendFailed' };
    return { ok: true };
  }, []);

  const verifyEmailOtp = useCallback(
    async (email: string, token: string): Promise<SignInEmailResult> => {
      const supabase = getSupabase();
      const { error } = await supabase.auth.verifyOtp({
        email: email.trim(),
        token: token.trim(),
        type: 'email',
      });
      if (error) return { ok: false, messageKey: 'auth.errors.otpInvalid' };
      return { ok: true };
    },
    [],
  );

  const signOut = useCallback(async () => {
    const supabase = getSupabase();
    // 서버 호출이 실패하면 supabase-js가 저장된 세션을 남기므로, 새로고침 후에도 로그아웃이 유지되게 이 기기 세션만이라도 지운다
    const { error } = await supabase.auth.signOut().catch((e: unknown) => ({ error: e }));
    if (error) await supabase.auth.signOut({ scope: 'local' });
    setSession(null);
    setUser(null);
    setProfile(null);
  }, []);

  const saveProfileSetup = useCallback(async (input: { nickname: string; locale: string }) => {
    const next = await updateProfile({
      nickname: input.nickname.trim().slice(0, 20),
      locale: input.locale,
    });
    setProfile(next);
    await setLocale(next.locale === 'en' ? 'en' : 'ko');
  }, []);

  const refreshProfile = useCallback(async () => {
    const next = await fetchOwnProfile();
    setProfile(next);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      ready,
      session,
      user,
      profile,
      needsProfileSetup: needsSetup(profile),
      signInWithOAuth,
      linkProvider,
      completeKakaoLogin,
      requestEmailOtp,
      verifyEmailOtp,
      signOut,
      saveProfileSetup,
      refreshProfile,
      rememberReturnTo,
      consumeReturnTo,
      appleEnabled: isAppleEnabled(),
      authProviders: getAuthProviders(),
    }),
    [
      ready,
      session,
      user,
      profile,
      signInWithOAuth,
      linkProvider,
      requestEmailOtp,
      verifyEmailOtp,
      signOut,
      saveProfileSetup,
      refreshProfile,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth는 AuthProvider 안에서만 쓸 수 있어요');
  return ctx;
}

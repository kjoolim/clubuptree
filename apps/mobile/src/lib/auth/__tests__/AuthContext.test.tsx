import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { AuthProvider, useAuth } from '../AuthContext';

const mockSignInWithOAuth = jest.fn();
const mockStartKakaoLogin = jest.fn();

jest.mock('../../supabase/client', () => ({
  getSupabase: () => ({
    auth: {
      getSession: () => Promise.resolve({ data: { session: null } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: jest.fn() } } }),
      signInWithOAuth: (...args: unknown[]) => mockSignInWithOAuth(...args),
    },
  }),
}));

jest.mock('../../../features/auth/api', () => ({
  ensureProfile: jest.fn(),
  fetchOwnProfile: jest.fn(),
  updateProfile: jest.fn(),
}));

jest.mock('../../i18n', () => ({ setLocale: jest.fn() }));

jest.mock('../kakaoOidc', () => ({
  startKakaoLogin: () => mockStartKakaoLogin(),
  completeKakaoLogin: jest.fn(),
}));

jest.mock('../redirect', () => ({
  getOAuthRedirectTo: () => 'https://app.example/login',
  rememberReturnTo: jest.fn(),
  consumeReturnTo: jest.fn(),
}));

function wrapper({ children }: { children: ReactNode }) {
  return <AuthProvider>{children}</AuthProvider>;
}

describe('AuthContext signInWithOAuth', () => {
  beforeEach(() => {
    mockSignInWithOAuth.mockReset();
    mockSignInWithOAuth.mockResolvedValue({ data: {}, error: null });
    mockStartKakaoLogin.mockReset();
    mockStartKakaoLogin.mockResolvedValue(undefined);
  });

  it('카카오 로그인은 Supabase Kakao 제공자(account_email 고정 요청)를 쓰지 않고 OIDC로 시작한다', async () => {
    const { result } = await renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.ready).toBe(true));

    await act(async () => {
      await result.current.signInWithOAuth('kakao');
    });

    expect(mockStartKakaoLogin).toHaveBeenCalledTimes(1);
    expect(mockSignInWithOAuth).not.toHaveBeenCalled();
  });

  it('Google 로그인은 Supabase OAuth 리다이렉트를 쓴다', async () => {
    const { result } = await renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.ready).toBe(true));

    await act(async () => {
      await result.current.signInWithOAuth('google');
    });

    expect(mockSignInWithOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: { redirectTo: 'https://app.example/login', skipBrowserRedirect: false },
    });
    expect(mockStartKakaoLogin).not.toHaveBeenCalled();
  });
});

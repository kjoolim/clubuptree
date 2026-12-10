import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { AuthProvider, useAuth } from '../AuthContext';

const mockSignInWithOAuth = jest.fn();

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
  });

  it('카카오 로그인은 이메일 scope를 추가로 요청하지 않는다', async () => {
    const { result } = await renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.ready).toBe(true));

    await act(async () => {
      await result.current.signInWithOAuth('kakao');
    });

    expect(mockSignInWithOAuth).toHaveBeenCalledTimes(1);
    const [{ provider, options }] = mockSignInWithOAuth.mock.calls[0] as [
      { provider: string; options: { scopes?: string; queryParams?: Record<string, string> } },
    ];
    expect(provider).toBe('kakao');
    expect(options.scopes ?? '').not.toContain('account_email');
    expect(JSON.stringify(options.queryParams ?? {})).not.toContain('account_email');
  });
});

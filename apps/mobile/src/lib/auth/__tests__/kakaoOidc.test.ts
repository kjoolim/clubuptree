import { completeKakaoLogin, randomToken, sha256Hex, startKakaoLogin } from '../kakaoOidc';

const mockRequestAuthorizeUrl = jest.fn();
const mockExchange = jest.fn();
const mockSignInWithIdToken = jest.fn();
const mockLinkIdToken = jest.fn();
const mockOpen = jest.fn();
let mockPending: string | null = null;
let mockSupported = true;
let mockOrigin = 'https://app.example';

jest.mock('../../../features/auth/api', () => {
  class KakaoLinkRequiredError extends Error {
    mockEmail: string | null;
    mockProviders: string[];
    constructor(mockEmail: string | null, mockProviders: string[]) {
      super('EMAIL_LINK_REQUIRED');
      this.mockEmail = mockEmail;
      this.mockProviders = mockProviders;
    }
    get email() {
      return this.mockEmail;
    }
    get providers() {
      return this.mockProviders;
    }
  }
  return {
    KakaoLinkRequiredError,
    requestKakaoAuthorizeUrl: (input: unknown) => mockRequestAuthorizeUrl(input),
    exchangeKakaoCode: (input: unknown) => mockExchange(input),
    signInWithKakaoIdToken: (input: unknown) => mockSignInWithIdToken(input),
  };
});

jest.mock('../../../features/account/api', () => ({
  linkKakaoIdToken: (input: unknown) => mockLinkIdToken(input),
}));

jest.mock('../../platform/kakaoRedirect', () => ({
  kakaoRedirect: {
    get supported() {
      return mockSupported;
    },
    origin: () => mockOrigin,
    savePending: (value: string) => {
      mockPending = value;
    },
    takePending: () => {
      const value = mockPending;
      mockPending = null;
      return value;
    },
    open: (url: string) => mockOpen(url),
  },
}));

jest.mock('../../env', () => ({ getSiteUrl: () => 'http://localhost:8081' }));

const AUTHORIZE_URL = 'https://kauth.kakao.com/oauth/authorize?client_id=k';

describe('카카오 OIDC 로그인', () => {
  beforeEach(() => {
    mockPending = null;
    mockSupported = true;
    mockOrigin = 'https://app.example';
    mockRequestAuthorizeUrl.mockReset().mockResolvedValue(AUTHORIZE_URL);
    mockExchange.mockReset().mockResolvedValue({ idToken: 'id.token.value', emailVerified: true });
    mockLinkIdToken.mockReset().mockResolvedValue(undefined);
    mockSignInWithIdToken.mockReset().mockResolvedValue(undefined);
    mockOpen.mockReset();
  });

  it('sha256Hex는 표준 테스트 벡터와 같다', async () => {
    await expect(sha256Hex('abc')).resolves.toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  it('randomToken은 매번 다른 base64url 값이다', () => {
    const a = randomToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(randomToken()).not.toBe(a);
  });

  it('시작하면 nonce 해시를 카카오에 보내고 원래 nonce는 탭에만 저장한 뒤 이동한다', async () => {
    await startKakaoLogin();

    const pending = JSON.parse(mockPending ?? '{}');
    expect(pending.redirectUri).toBe('https://app.example/auth/kakao');
    expect(mockRequestAuthorizeUrl).toHaveBeenCalledWith({
      redirect_uri: 'https://app.example/auth/kakao',
      state: pending.state,
      nonce: await sha256Hex(pending.nonce),
    });
    expect(mockOpen).toHaveBeenCalledWith(AUTHORIZE_URL);
  });

  it('콜백 주소는 설정된 사이트 주소가 아니라 지금 열린 origin을 따른다', async () => {
    mockOrigin = 'https://clubuptree-git-preview.vercel.app';
    await startKakaoLogin();
    expect(mockRequestAuthorizeUrl).toHaveBeenCalledWith(
      expect.objectContaining({
        redirect_uri: 'https://clubuptree-git-preview.vercel.app/auth/kakao',
      }),
    );
    expect(JSON.parse(mockPending ?? '{}').redirectUri).toBe(
      'https://clubuptree-git-preview.vercel.app/auth/kakao',
    );
  });

  it('리다이렉트를 못 쓰는 플랫폼(2차 네이티브)에서는 시작하지 않는다', async () => {
    mockSupported = false;
    await expect(startKakaoLogin()).rejects.toThrow('KAKAO_LOGIN_UNSUPPORTED');
    expect(mockOpen).not.toHaveBeenCalled();
  });

  it('콜백에서 코드를 교환하고 원래 nonce로 Supabase 세션을 만든다', async () => {
    await startKakaoLogin();
    const pending = JSON.parse(mockPending ?? '{}');

    const result = await completeKakaoLogin({ code: 'c0de', state: pending.state });

    expect(result).toEqual({ ok: true, linked: false });
    expect(mockExchange).toHaveBeenCalledWith({
      redirect_uri: 'https://app.example/auth/kakao',
      code: 'c0de',
    });
    expect(mockSignInWithIdToken).toHaveBeenCalledWith({
      token: 'id.token.value',
      nonce: pending.nonce,
    });
  });

  it('state가 다르면 교환하지 않는다', async () => {
    await startKakaoLogin();
    const result = await completeKakaoLogin({ code: 'c0de', state: 'other' });
    expect(result).toEqual({ ok: false, messageKey: 'auth.errors.oauthFailed' });
    expect(mockExchange).not.toHaveBeenCalled();
  });

  it('같은 콜백을 두 번 처리하지 않는다', async () => {
    await startKakaoLogin();
    const { state } = JSON.parse(mockPending ?? '{}');
    await completeKakaoLogin({ code: 'c0de', state });
    const again = await completeKakaoLogin({ code: 'c0de', state });
    expect(again.ok).toBe(false);
    expect(mockExchange).toHaveBeenCalledTimes(1);
  });

  it('회원이 동의 화면에서 취소하면 취소 안내를 보여준다', async () => {
    await startKakaoLogin();
    const result = await completeKakaoLogin({ error: 'access_denied' });
    expect(result).toEqual({ ok: false, messageKey: 'auth.errors.kakaoCancelled' });
    expect(mockPending).toBeNull();
  });

  it('교환이나 세션 생성이 실패하면 로그인 실패로 알린다', async () => {
    await startKakaoLogin();
    const { state } = JSON.parse(mockPending ?? '{}');
    mockSignInWithIdToken.mockRejectedValueOnce(new Error('Nonces mismatch'));
    const result = await completeKakaoLogin({ code: 'c0de', state });
    expect(result).toEqual({ ok: false, messageKey: 'auth.errors.oauthFailed' });
  });

  it('연결 모드는 로그인한 세션으로 교환해 그 계정에 카카오를 연결한다 (FR-A34 ⑤)', async () => {
    await startKakaoLogin('link');
    const pending = JSON.parse(mockPending ?? '{}');
    expect(pending.mode).toBe('link');

    const result = await completeKakaoLogin({ code: 'c0de', state: pending.state });

    expect(result).toEqual({ ok: true, linked: true });
    expect(mockExchange).toHaveBeenCalledWith({
      redirect_uri: 'https://app.example/auth/kakao',
      code: 'c0de',
      link: true,
    });
    expect(mockLinkIdToken).toHaveBeenCalledWith({ token: 'id.token.value', nonce: pending.nonce });
    expect(mockSignInWithIdToken).not.toHaveBeenCalled();
  });

  it('미인증 이메일이 다른 계정 것이면 세션을 만들지 않고 연결 안내 정보를 돌려준다 (TC-AUTH-05)', async () => {
    const { KakaoLinkRequiredError } = jest.requireMock('../../../features/auth/api') as {
      KakaoLinkRequiredError: new (email: string | null, providers: string[]) => Error;
    };
    await startKakaoLogin();
    const { state } = JSON.parse(mockPending ?? '{}');
    mockExchange.mockRejectedValueOnce(new KakaoLinkRequiredError('a@x.com', ['email']));

    const result = await completeKakaoLogin({ code: 'c0de', state });

    expect(result).toEqual({
      ok: false,
      messageKey: 'auth.errors.emailLinkRequired',
      linkRequired: { email: 'a@x.com', providers: ['email'] },
    });
    expect(mockSignInWithIdToken).not.toHaveBeenCalled();
  });
});

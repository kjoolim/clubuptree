import { fireEvent, render, waitFor } from '@testing-library/react-native';

import { ThemeProvider } from '../../../ui/theme';
import { KakaoCallbackScreen } from '../screens/KakaoCallbackScreen';

const mockReplace = jest.fn();
const mockComplete = jest.fn();
let mockParams: Record<string, string> = {};
let mockAuth: Record<string, unknown> = {};

jest.mock('expo-router', () => ({
  useRouter: () => ({ replace: mockReplace }),
  useLocalSearchParams: () => mockParams,
}));

jest.mock('../../../lib/auth/AuthContext', () => ({
  useAuth: () => mockAuth,
}));

const mockSavePending = jest.fn();
jest.mock('../../account/pendingLink', () => ({
  savePendingLink: (v: unknown) => mockSavePending(v),
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

function renderScreen() {
  return render(
    <ThemeProvider>
      <KakaoCallbackScreen />
    </ThemeProvider>,
  );
}

describe('카카오 로그인 콜백 화면', () => {
  beforeEach(() => {
    mockReplace.mockReset();
    mockComplete.mockReset();
    mockParams = { code: 'c0de', state: 's' };
    mockAuth = {
      session: null,
      profile: null,
      needsProfileSetup: true,
      completeKakaoLogin: mockComplete,
      consumeReturnTo: (fallback: string) => fallback,
    };
  });

  it('주소의 code·state로 로그인을 한 번만 마무리한다', async () => {
    mockComplete.mockResolvedValue({ ok: true });
    const screen = await renderScreen();
    expect(screen.getByLabelText('auth.kakaoCallback.loading')).toBeTruthy();
    await waitFor(() => expect(mockComplete).toHaveBeenCalledTimes(1));
    expect(mockComplete).toHaveBeenCalledWith({ code: 'c0de', state: 's', error: undefined });
  });

  it('세션과 프로필이 준비되면 처음 회원은 프로필 확인으로 간다', async () => {
    mockComplete.mockResolvedValue({ ok: true });
    const screen = await renderScreen();
    await waitFor(() => expect(mockComplete).toHaveBeenCalled());
    mockAuth = {
      ...mockAuth,
      session: { access_token: 'x' },
      profile: { id: 'u', nickname: '회원' },
      needsProfileSetup: true,
    };
    await screen.rerender(
      <ThemeProvider>
        <KakaoCallbackScreen />
      </ThemeProvider>,
    );
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/setup-profile'));
  });

  it('프로필이 있으면 index(/)로 보내 클럽 홈·시작을 가른다', async () => {
    mockComplete.mockResolvedValue({ ok: true });
    const screen = await renderScreen();
    await waitFor(() => expect(mockComplete).toHaveBeenCalled());
    mockAuth = {
      ...mockAuth,
      session: { access_token: 'x' },
      profile: { id: 'u', nickname: '민수' },
      needsProfileSetup: false,
    };
    await screen.rerender(
      <ThemeProvider>
        <KakaoCallbackScreen />
      </ThemeProvider>,
    );
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
  });

  it('실패하면 안내와 다시 로그인 버튼을 보여준다', async () => {
    mockParams = { error: 'access_denied' };
    mockComplete.mockResolvedValue({ ok: false, messageKey: 'auth.errors.kakaoCancelled' });
    const screen = await renderScreen();
    await waitFor(() => expect(screen.getByLabelText('auth.errors.kakaoCancelled')).toBeTruthy());
    fireEvent.press(screen.getByRole('button', { name: 'auth.kakaoCallback.retry' }));
    expect(mockReplace).toHaveBeenCalledWith('/login');
  });

  it('카카오 연결(link)이 끝나면 내 정보로 돌아간다', async () => {
    mockComplete.mockResolvedValue({ ok: true, linked: true });
    await renderScreen();
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/me'));
  });

  it('미인증 이메일이 다른 계정 것이면 연결 정보를 저장하고 SCR-012b로 간다 (TC-AUTH-05)', async () => {
    mockSavePending.mockResolvedValue(undefined);
    mockComplete.mockResolvedValue({
      ok: false,
      messageKey: 'auth.errors.emailLinkRequired',
      linkRequired: { email: 'a@x.com', providers: ['email'] },
    });
    await renderScreen();
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/account-link'));
    expect(mockSavePending).toHaveBeenCalledWith({
      provider: 'kakao',
      email: 'a@x.com',
      providers: ['email'],
      stage: 'confirm',
    });
  });
});

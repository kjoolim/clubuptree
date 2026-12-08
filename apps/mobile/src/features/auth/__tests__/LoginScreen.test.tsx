import { fireEvent, render } from '@testing-library/react-native';

import { ThemeProvider } from '../../../ui/theme';
import { LoginScreen } from '../screens/LoginScreen';

const mockSignInWithOAuth = jest.fn();
const mockRequestEmailOtp = jest.fn();
const mockVerifyEmailOtp = jest.fn();

jest.mock('../../../lib/auth/AuthContext', () => ({
  useAuth: () => ({
    signInWithOAuth: mockSignInWithOAuth,
    requestEmailOtp: mockRequestEmailOtp,
    verifyEmailOtp: mockVerifyEmailOtp,
    appleEnabled: false,
  }),
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

describe('TC-APP-AUTH-02 LoginScreen', () => {
  beforeEach(() => {
    mockSignInWithOAuth.mockReset();
    mockRequestEmailOtp.mockReset();
    mockVerifyEmailOtp.mockReset();
  });

  it('카카오·Google·이메일 OTP 진입점을 역할로 찾을 수 있다', async () => {
    const { getByLabelText, queryByLabelText } = await render(
      <ThemeProvider>
        <LoginScreen />
      </ThemeProvider>,
    );
    expect(getByLabelText('auth.login.kakao')).toBeTruthy();
    expect(getByLabelText('auth.login.google')).toBeTruthy();
    expect(getByLabelText('auth.login.emailPlaceholder')).toBeTruthy();
    expect(getByLabelText('auth.login.sendOtp')).toBeTruthy();
    expect(queryByLabelText('auth.login.apple')).toBeNull();
  });

  it('카카오 버튼을 누르면 OAuth를 시작한다', async () => {
    mockSignInWithOAuth.mockResolvedValue(undefined);
    const { getByLabelText } = await render(
      <ThemeProvider>
        <LoginScreen />
      </ThemeProvider>,
    );
    fireEvent.press(getByLabelText('auth.login.kakao'));
    expect(mockSignInWithOAuth).toHaveBeenCalledWith('kakao');
  });
});

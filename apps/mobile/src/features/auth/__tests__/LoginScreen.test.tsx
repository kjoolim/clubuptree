import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { setLocale } from '../../../lib/i18n';
import { ThemeProvider } from '../../../ui/theme';
import { partner } from '../../../ui/tokens';
import { LoginScreen } from '../screens/LoginScreen';

const mockSignInWithOAuth = jest.fn();
const mockRequestEmailOtp = jest.fn();
const mockVerifyEmailOtp = jest.fn();
const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockRememberReturnTo = jest.fn();
const mockPeekReturnTo = jest.fn((): string | null => null);
const mockClearReturnTo = jest.fn();
let mockProviders = ['kakao', 'google', 'email'];

let mockParams: { email?: string; intent?: string } = {};
let mockAuth = {
  ready: true,
  session: null as object | null,
  needsProfileSetup: false,
};

const mockRedirect = jest.fn((props: { href: string }) => {
  mockRedirect.href = props.href;
  return null;
}) as jest.Mock & { href?: string };

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace }),
  useLocalSearchParams: () => mockParams,
  Redirect: (props: { href: string }) => mockRedirect(props),
}));

jest.mock('../../../lib/auth/redirect', () => ({
  peekReturnTo: () => mockPeekReturnTo(),
  clearReturnTo: () => mockClearReturnTo(),
  rememberReturnTo: (...args: unknown[]) => mockRememberReturnTo(...args),
  consumeReturnTo: (fallback: string) => mockPeekReturnTo() ?? fallback,
}));

jest.mock('../../../lib/auth/AuthContext', () => ({
  useAuth: () => ({
    ready: mockAuth.ready,
    session: mockAuth.session,
    needsProfileSetup: mockAuth.needsProfileSetup,
    signInWithOAuth: mockSignInWithOAuth,
    requestEmailOtp: mockRequestEmailOtp,
    verifyEmailOtp: mockVerifyEmailOtp,
    rememberReturnTo: mockRememberReturnTo,
    authProviders: mockProviders,
  }),
}));

async function renderLogin() {
  return render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider initialMode="light">
        <LoginScreen />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe('TC-APP-AUTH-02 SCR-003 로그인 (T-010c, 목업 Login)', () => {
  beforeEach(async () => {
    await setLocale('ko');
    jest.clearAllMocks();
    mockProviders = ['kakao', 'google', 'email'];
    mockParams = {};
    mockAuth = { ready: true, session: null, needsProfileSetup: false };
    mockPeekReturnTo.mockReturnValue(null);
    delete mockRedirect.href;
  });

  it('목업 순서대로 로고·헤드라인·카카오·Google·이메일·약관·초대 링크가 있다', async () => {
    const { getByRole, getByText, getByLabelText, queryByRole } = await renderLogin();
    expect(getByRole('header', { name: 'ClubUpTree' })).toBeTruthy();
    expect(getByText('골프 · 족구 동호회 운영 앱')).toBeTruthy();
    expect(getByText(/단톡방 대신,/)).toBeTruthy();
    expect(getByText('동호회')).toBeTruthy();
    expect(getByText('비밀번호 없이 바로 시작해요')).toBeTruthy();
    expect(getByRole('button', { name: '카카오로 시작하기' })).toBeTruthy();
    expect(getByRole('button', { name: 'Google 계정으로 계속하기' })).toBeTruthy();
    expect(getByText('또는 이메일로')).toBeTruthy();
    expect(getByLabelText('email@example.com')).toBeTruthy();
    expect(getByRole('button', { name: '인증번호 받기' })).toBeTruthy();
    expect(getByText(/이용약관과 개인정보처리방침에 동의/)).toBeTruthy();
    expect(getByRole('link', { name: '초대 링크를 받았어요' })).toBeTruthy();
    expect(queryByRole('button', { name: 'Apple로 계속' })).toBeNull();
  });

  it('카카오 버튼은 카카오 가이드 색(#FEE500)이고 누르면 카카오 로그인을 시작한다', async () => {
    mockSignInWithOAuth.mockResolvedValue(undefined);
    const { getByRole } = await renderLogin();
    const kakao = getByRole('button', { name: '카카오로 시작하기' });
    expect(StyleSheet.flatten(kakao.props.style)).toMatchObject({
      backgroundColor: partner.kakao.container,
      borderRadius: partner.kakao.radius,
    });
    await fireEvent.press(kakao);
    expect(mockSignInWithOAuth).toHaveBeenCalledWith('kakao');
  });

  it('Google 버튼은 Google 가이드 라이트(흰 배경·#747775 테두리)이고 누르면 Google 로그인을 시작한다', async () => {
    mockSignInWithOAuth.mockResolvedValue(undefined);
    const { getByRole } = await renderLogin();
    const google = getByRole('button', { name: 'Google 계정으로 계속하기' });
    expect(StyleSheet.flatten(google.props.style)).toMatchObject({
      backgroundColor: partner.google.container,
      borderColor: partner.google.stroke,
      borderWidth: 1,
    });
    await fireEvent.press(google);
    expect(mockSignInWithOAuth).toHaveBeenCalledWith('google');
  });

  it('로그인 시작이 실패하면 오류 문장을 보여 준다', async () => {
    mockSignInWithOAuth.mockRejectedValue(new Error('x'));
    const { getByRole, findByText } = await renderLogin();
    await fireEvent.press(getByRole('button', { name: '카카오로 시작하기' }));
    expect(await findByText('로그인을 시작하지 못했어요')).toBeTruthy();
  });

  it('이메일 인증번호를 받으면 번호 입력칸이 나오고 인증한다', async () => {
    mockRequestEmailOtp.mockResolvedValue({ ok: true });
    mockVerifyEmailOtp.mockResolvedValue({ ok: true });
    const { getByRole, getByLabelText, findByLabelText } = await renderLogin();
    await fireEvent.changeText(getByLabelText('email@example.com'), 'a@b.co');
    await fireEvent.press(getByRole('button', { name: '인증번호 받기' }));
    expect(mockRequestEmailOtp).toHaveBeenCalledWith('a@b.co');
    await fireEvent.changeText(await findByLabelText('6자리 인증번호'), '123456');
    await fireEvent.press(getByRole('button', { name: '인증하고 시작' }));
    expect(mockVerifyEmailOtp).toHaveBeenCalledWith('a@b.co', '123456');
  });

  it('초대 링크를 붙여 넣으면 초대 화면으로 간다', async () => {
    const { getByRole, getByLabelText } = await renderLogin();
    await fireEvent.press(getByRole('link', { name: '초대 링크를 받았어요' }));
    await fireEvent.changeText(
      getByLabelText('초대 링크 또는 초대코드'),
      'https://app.clubuptree.app/invite/AB12CD',
    );
    await fireEvent.press(getByRole('button', { name: '열기' }));
    expect(mockPush).toHaveBeenCalledWith('/invite/AB12CD');
  });

  it('초대 링크가 형식에 안 맞으면 안내하고 이동하지 않는다', async () => {
    const { getByRole, getByLabelText, findByText } = await renderLogin();
    await fireEvent.press(getByRole('link', { name: '초대 링크를 받았어요' }));
    await fireEvent.changeText(getByLabelText('초대 링크 또는 초대코드'), 'hello');
    await fireEvent.press(getByRole('button', { name: '열기' }));
    expect(await findByText('초대 링크나 6자리 초대코드를 확인해 주세요')).toBeTruthy();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('Apple을 켜면 Apple 버튼도 보인다', async () => {
    mockProviders = ['kakao', 'google', 'apple', 'email'];
    const { getByRole } = await renderLogin();
    expect(getByRole('button', { name: 'Apple로 계속' })).toBeTruthy();
  });

  it('TC-AUTH-10 설정 안 된 수단은 숨긴다: 기본(kakao,email)이면 Google 버튼이 없다', async () => {
    mockProviders = ['kakao', 'email'];
    const { getByRole, queryByRole, getByLabelText } = await renderLogin();
    expect(getByRole('button', { name: '카카오로 시작하기' })).toBeTruthy();
    expect(queryByRole('button', { name: 'Google 계정으로 계속하기' })).toBeNull();
    expect(getByLabelText('email@example.com')).toBeTruthy();
  });

  it('이메일 수단이 꺼져 있으면 이메일 입력도 없다', async () => {
    mockProviders = ['kakao'];
    const { queryByLabelText, queryByText } = await renderLogin();
    expect(queryByLabelText('email@example.com')).toBeNull();
    expect(queryByText('또는 이메일로')).toBeNull();
  });

  it('연결 흐름에서 넘어오면 이메일을 미리 채운다 (SCR-012b)', async () => {
    mockParams = { email: 'a@x.com' };
    const { getByLabelText } = await renderLogin();
    expect(getByLabelText('email@example.com').props.value).toBe('a@x.com');
  });

  it('ready false→true·session null→set 전환에서 예외 없이 Redirect한다 (#300)', async () => {
    mockAuth = { ready: false, session: null, needsProfileSetup: false };
    const view = await renderLogin();
    expect(view.getByRole('button', { name: '카카오로 시작하기' })).toBeTruthy();
    expect(mockRedirect).not.toHaveBeenCalled();

    mockAuth = { ready: true, session: { user: { id: 'u1' } }, needsProfileSetup: false };
    await act(async () => {
      view.rerender(
        <SafeAreaProvider
          initialMetrics={{
            frame: { x: 0, y: 0, width: 390, height: 844 },
            insets: { top: 0, left: 0, right: 0, bottom: 0 },
          }}
        >
          <ThemeProvider initialMode="light">
            <LoginScreen />
          </ThemeProvider>
        </SafeAreaProvider>,
      );
    });

    await waitFor(() => expect(mockRedirect).toHaveBeenCalled());
    expect(mockRedirect.href).toBe('/');
  });

  it('intent=create-club 이고 세션이 있으면 /club/new로 Redirect한다', async () => {
    mockParams = { intent: 'create-club' };
    mockAuth = { ready: true, session: { user: { id: 'u1' } }, needsProfileSetup: false };
    await renderLogin();
    await waitFor(() => expect(mockRedirect.href).toBe('/club/new'));
  });

  it('intent=create-club 이고 프로필 설정이 필요하면 setup-profile로 보내고 returnTo를 남긴다', async () => {
    mockParams = { intent: 'create-club' };
    mockAuth = { ready: true, session: { user: { id: 'u1' } }, needsProfileSetup: true };
    await renderLogin();
    await waitFor(() => expect(mockRedirect.href).toBe('/setup-profile'));
    expect(mockRememberReturnTo).toHaveBeenCalledWith('/club/new');
  });

  it('intent=join 이고 세션이 있으면 초대 코드 입력을 연다', async () => {
    mockParams = { intent: 'join' };
    mockAuth = { ready: true, session: { user: { id: 'u1' } }, needsProfileSetup: false };
    const { findByLabelText, findByRole } = await renderLogin();
    expect(await findByLabelText('초대 링크 또는 초대코드')).toBeTruthy();
    expect(await findByRole('button', { name: '열기' })).toBeTruthy();
    expect(mockRedirect).not.toHaveBeenCalled();
  });
});

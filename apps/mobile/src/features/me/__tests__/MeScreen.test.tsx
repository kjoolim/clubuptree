import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { setLocale } from '../../../lib/i18n';
import { ThemeProvider } from '../../../ui/theme';
import { useClubStore } from '../../club/clubStore';
import { MeScreen } from '../screens/MeScreen';

const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockLogout = jest.fn();
const mockSaveProfileSetup = jest.fn();
const mockSignOut = jest.fn();
const mockListMyClubs = jest.fn();
const mockSavePrefs = jest.fn();
const mockFetchStatus = jest.fn();
const mockUnlink = jest.fn();
const mockLinkProvider = jest.fn();
let mockSession: object | null = { access_token: 'x' };
let mockProviders = ['kakao', 'google', 'email'];

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace, back: jest.fn(), canGoBack: () => true }),
  Redirect: ({ href }: { href: string }) => {
    mockReplace(href);
    return null;
  },
}));

jest.mock('../../../lib/auth/AuthContext', () => ({
  useAuth: () => ({
    ready: true,
    session: mockSession,
    user: { id: 'u1', app_metadata: { provider: 'kakao' } },
    profile: { id: 'u1', nickname: '김민준', locale: 'ko' },
    signOut: mockSignOut,
    saveProfileSetup: mockSaveProfileSetup,
    linkProvider: (p: string) => mockLinkProvider(p),
    authProviders: mockProviders,
  }),
}));

jest.mock('../../account/api', () => ({
  fetchAccountStatus: () => mockFetchStatus(),
  unlinkProvider: (p: string) => mockUnlink(p),
}));

const STATUS = {
  email: 'minjun@example.com',
  email_verified: true,
  providers: ['email', 'kakao'],
  needs_email: false,
  conflict: null,
};

jest.mock('../../club/membersApi', () => ({
  listMyClubs: () => mockListMyClubs(),
}));

jest.mock('../logout', () => ({
  logout: (deps: unknown) => mockLogout(deps),
}));

jest.mock('../preferences', () => {
  const actual = jest.requireActual('../preferences');
  return {
    ...actual,
    loadDisplayPrefs: async () => actual.DEFAULT_DISPLAY_PREFS,
    saveDisplayPrefs: (p: unknown) => mockSavePrefs(p),
  };
});

const CLUBS = [
  { id: 'c1', name: '위시티 자이 굿샷', sport: 'golf', role: 'admin', level: 7 },
  { id: 'c2', name: '위시티 족구', sport: 'jokgu', role: 'member', level: 3 },
];

async function renderMe() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <QueryClientProvider client={client}>
        <ThemeProvider>
          <MeScreen />
        </ThemeProvider>
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
}

describe('SCR-502 내 정보 (T-010b, 목업 Me)', () => {
  beforeEach(async () => {
    await setLocale('ko');
    jest.clearAllMocks();
    mockSession = { access_token: 'x' };
    mockListMyClubs.mockResolvedValue(CLUBS);
    mockLogout.mockResolvedValue(undefined);
    mockSavePrefs.mockResolvedValue(undefined);
    useClubStore.setState({ activeClubId: 'c1', clubs: [] });
    mockProviders = ['kakao', 'google', 'email'];
    mockFetchStatus.mockResolvedValue(STATUS);
    mockUnlink.mockResolvedValue(undefined);
    mockLinkProvider.mockResolvedValue(undefined);
  });

  it('목업 순서대로 프로필·내 클럽·설정·계정을 보여 준다', async () => {
    const { getByText, getByRole, findByRole } = await renderMe();

    expect(getByRole('header', { name: '내 정보' })).toBeTruthy();
    expect(getByText('김민준')).toBeTruthy();
    expect(getByRole('button', { name: '닉네임 수정' })).toBeTruthy();
    expect(await findByRole('button', { name: '위시티 자이 굿샷 클럽 프로필, 운영진' })).toBeTruthy();
    expect(getByRole('button', { name: '위시티 족구 클럽 프로필, 회원' })).toBeTruthy();
    expect(getByText('Lv.7')).toBeTruthy();
    for (const name of ['성장', '배지·칭호', '내 클럽', '설정', '계정']) {
      expect(getByRole('header', { name })).toBeTruthy();
    }
    expect(getByRole('button', { name: '레벨, 경험치, 배지, 클럽별 기록' })).toBeTruthy();
    expect(getByRole('button', { name: '배지·칭호 도감 열기' })).toBeTruthy();
    expect(getByRole('button', { name: '알림 설정' })).toBeTruthy();
    expect(getByRole('button', { name: '화면 모드, 시스템 설정 따름' })).toBeTruthy();
    expect(getByRole('button', { name: '글자 크기, 보통' })).toBeTruthy();
    expect(getByRole('button', { name: '로그아웃' })).toBeTruthy();
    expect(getByRole('button', { name: '계정 삭제' })).toBeTruthy();
  });

  it('레벨과 기록은 내 프로필로 간다', async () => {
    const { getByRole } = await renderMe();
    await fireEvent.press(getByRole('button', { name: '레벨, 경험치, 배지, 클럽별 기록' }));
    expect(mockPush).toHaveBeenCalledWith('/me/profile');
  });

  it('클럽 프로필을 누르면 그 클럽을 고르고 SCR-426 화면으로 간다', async () => {
    const { findByRole } = await renderMe();
    await fireEvent.press(await findByRole('button', { name: '위시티 족구 클럽 프로필, 회원' }));
    await waitFor(() => expect(useClubStore.getState().activeClubId).toBe('c2'));
    expect(mockPush).toHaveBeenCalledWith('/club/display-name');
  });

  it('알림 설정은 기존 알림 설정 화면을 연다', async () => {
    const { getByRole } = await renderMe();
    await fireEvent.press(getByRole('button', { name: '알림 설정' }));
    expect(mockPush).toHaveBeenCalledWith('/notifications/settings');
  });

  it('화면 모드는 고르면 저장만 한다', async () => {
    const { getByRole, findByRole } = await renderMe();
    await fireEvent.press(getByRole('button', { name: '화면 모드, 시스템 설정 따름' }));
    await fireEvent.press(getByRole('button', { name: '어둡게' }));
    await waitFor(() =>
      expect(mockSavePrefs).toHaveBeenCalledWith({ themeMode: 'dark', textSize: 'normal' }),
    );
    expect(await findByRole('button', { name: '화면 모드, 어둡게' })).toBeTruthy();
  });

  it('글자 크기도 고르면 저장한다', async () => {
    const { getByRole } = await renderMe();
    await fireEvent.press(getByRole('button', { name: '글자 크기, 보통' }));
    await fireEvent.press(getByRole('button', { name: '크게' }));
    await waitFor(() =>
      expect(mockSavePrefs).toHaveBeenCalledWith({ themeMode: 'system', textSize: 'large' }),
    );
  });

  it('닉네임을 고쳐 저장한다', async () => {
    mockSaveProfileSetup.mockResolvedValue(undefined);
    const { getByRole, getByLabelText, findByText } = await renderMe();
    await fireEvent.press(getByRole('button', { name: '닉네임 수정' }));
    await fireEvent.changeText(getByLabelText('닉네임'), '  민준  ');
    await fireEvent.press(getByRole('button', { name: '저장' }));
    await waitFor(() =>
      expect(mockSaveProfileSetup).toHaveBeenCalledWith({ nickname: '민준', locale: 'ko' }),
    );
    expect(await findByText('닉네임을 바꿨어요')).toBeTruthy();
  });

  it('빈 닉네임은 저장하지 않는다', async () => {
    const { getByRole, getByLabelText, findByText } = await renderMe();
    await fireEvent.press(getByRole('button', { name: '닉네임 수정' }));
    await fireEvent.changeText(getByLabelText('닉네임'), '   ');
    await fireEvent.press(getByRole('button', { name: '저장' }));
    expect(await findByText('닉네임은 1~20자로 적어 주세요')).toBeTruthy();
    expect(mockSaveProfileSetup).not.toHaveBeenCalled();
  });

  it('로그아웃 행을 누르면 바로 나가지 않고 확인부터 묻는다', async () => {
    const { getByRole, getByText } = await renderMe();
    await fireEvent.press(getByRole('button', { name: '로그아웃' }));
    expect(getByText('로그아웃할까요?')).toBeTruthy();
    expect(getByText('다시 로그인하면 기록은 그대로 있어요')).toBeTruthy();
    expect(getByRole('button', { name: '취소' })).toBeTruthy();
    expect(mockLogout).not.toHaveBeenCalled();
  });

  it('확인 시트에서 [로그아웃]을 누르면 logout 후 /login으로 바꾼다', async () => {
    const { getByRole, getAllByRole } = await renderMe();
    await fireEvent.press(getByRole('button', { name: '로그아웃' }));
    const logoutButtons = getAllByRole('button', { name: '로그아웃' });
    await fireEvent.press(logoutButtons[logoutButtons.length - 1]!);
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/login'));
    expect(mockLogout).toHaveBeenCalledWith(
      expect.objectContaining({ signOut: mockSignOut, queryClient: expect.anything() }),
    );
  });

  it('로그아웃이 실패하면 시트에 오류를 보여 주고 머문다', async () => {
    mockLogout.mockRejectedValue(new Error('x'));
    const { getByRole, getAllByRole, findByText } = await renderMe();
    await fireEvent.press(getByRole('button', { name: '로그아웃' }));
    const logoutButtons = getAllByRole('button', { name: '로그아웃' });
    await fireEvent.press(logoutButtons[logoutButtons.length - 1]!);
    expect(await findByText('로그아웃하지 못했어요. 다시 시도해 주세요')).toBeTruthy();
    expect(mockReplace).not.toHaveBeenCalledWith('/login');
  });

  it('계정 삭제는 계정 화면으로 이동한다', async () => {
    const { getByRole } = await renderMe();
    await fireEvent.press(getByRole('button', { name: '계정 삭제' }));
    expect(mockPush).toHaveBeenCalledWith('/settings/account');
    expect(mockLogout).not.toHaveBeenCalled();
  });

  it('가입한 클럽이 없으면 빈 상태와 [클럽 시작하기]를 보여 준다', async () => {
    mockListMyClubs.mockResolvedValue([]);
    const { findByText, getByRole } = await renderMe();
    expect(await findByText('아직 가입한 클럽이 없어요')).toBeTruthy();
    await fireEvent.press(getByRole('button', { name: '클럽 시작하기' }));
    expect(mockPush).toHaveBeenCalledWith('/start');
  });

  it('클럽 목록을 못 불러오면 [다시 시도]를 보여 준다', async () => {
    mockListMyClubs.mockRejectedValue(new Error('x'));
    const { findByText, getByRole } = await renderMe();
    expect(await findByText('클럽 목록을 불러오지 못했어요')).toBeTruthy();
    expect(getByRole('button', { name: '다시 시도' })).toBeTruthy();
  });

  it('로그인 방법: 대표 이메일·연결된 수단·연결하기·이메일 인증번호 사용 가능 (목업 Me, FR-A34 ⑤)', async () => {
    const { findByRole, getByRole, getByText } = await renderMe();
    expect(await findByRole('header', { name: '로그인 방법 · minjun@example.com' })).toBeTruthy();
    expect(getByRole('button', { name: '카카오 연결됨, 누르면 연결 해제' })).toBeTruthy();
    expect(getByRole('button', { name: 'Google 연결하기' })).toBeTruthy();
    expect(getByText('이메일 인증번호')).toBeTruthy();
    expect(getByText('사용 가능')).toBeTruthy();
    expect(getByText(/계정 확인·중복 가입 방지·계정 복구에만/)).toBeTruthy();
  });

  it('TC-AUTH-10 설정 안 된 Google은 연결하기도 숨긴다', async () => {
    mockProviders = ['kakao', 'email'];
    const { findByRole, queryByRole } = await renderMe();
    expect(await findByRole('button', { name: '카카오 연결됨, 누르면 연결 해제' })).toBeTruthy();
    expect(queryByRole('button', { name: 'Google 연결하기' })).toBeNull();
  });

  it("TC-AUTH-03 카카오 이메일이 미인증이면 '이메일 미확인'", async () => {
    mockFetchStatus.mockResolvedValue({ ...STATUS, email_verified: false, providers: ['kakao'] });
    const { findByText } = await renderMe();
    expect(await findByText('이메일 미확인')).toBeTruthy();
  });

  it("TC-AUTH-04 이메일이 없으면 제목에 이메일 없이 '이메일 미확인'", async () => {
    mockFetchStatus.mockResolvedValue({
      ...STATUS,
      email: null,
      email_verified: false,
      needs_email: true,
      providers: ['kakao'],
    });
    const { findByText, getByRole } = await renderMe();
    expect(await findByText('이메일 미확인')).toBeTruthy();
    expect(getByRole('header', { name: '로그인 방법' })).toBeTruthy();
  });

  it('연결하기를 누르면 그 수단 연결을 시작한다', async () => {
    const { findByRole } = await renderMe();
    await fireEvent.press(await findByRole('button', { name: 'Google 연결하기' }));
    expect(mockLinkProvider).toHaveBeenCalledWith('google');
  });

  it('연결된 수단은 확인 후 해제하고 다시 불러온다', async () => {
    const { findByRole, getByRole, findByText } = await renderMe();
    await fireEvent.press(await findByRole('button', { name: '카카오 연결됨, 누르면 연결 해제' }));
    await fireEvent.press(getByRole('button', { name: '연결 해제' }));
    await waitFor(() => expect(mockUnlink).toHaveBeenCalledWith('kakao'));
    expect(await findByText('카카오 연결을 해제했어요')).toBeTruthy();
    expect(mockFetchStatus).toHaveBeenCalledTimes(2);
  });

  it('TC-AUTH-07 마지막 로그인 방법은 해제 버튼이 비활성이다', async () => {
    mockFetchStatus.mockResolvedValue({ ...STATUS, providers: ['kakao'] });
    const { findByRole, getByRole, getByText } = await renderMe();
    await fireEvent.press(await findByRole('button', { name: '카카오 연결됨, 누르면 연결 해제' }));
    expect(getByText(/마지막 로그인 방법은 해제할 수 없어요/)).toBeTruthy();
    const button = getByRole('button', { name: '연결 해제' });
    expect(button.props.accessibilityState?.disabled).toBe(true);
    await fireEvent.press(button);
    expect(mockUnlink).not.toHaveBeenCalled();
  });

  it('해제가 서버에서 거부되면 오류를 보여 준다', async () => {
    mockUnlink.mockRejectedValue(new Error('single_identity_not_deletable'));
    const { findByRole, getByRole, findByText } = await renderMe();
    await fireEvent.press(await findByRole('button', { name: '카카오 연결됨, 누르면 연결 해제' }));
    await fireEvent.press(getByRole('button', { name: '연결 해제' }));
    expect(await findByText('연결을 해제하지 못했어요. 다시 시도해 주세요')).toBeTruthy();
  });

  it('세션이 없으면 로그인 화면으로 보낸다', async () => {
    mockSession = null;
    await renderMe();
    expect(mockReplace).toHaveBeenCalledWith('/login');
  });
});

import { render } from '@testing-library/react-native';

import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ThemeProvider } from '../../../ui/theme';
import { NotificationSettingsScreen } from '../screens/NotificationSettingsScreen';

const mockGetBrowserContext = jest.fn();

jest.mock('../../../lib/platform/browserEnv', () => ({
  getBrowserContext: () => mockGetBrowserContext(),
  openInExternalBrowser: jest.fn(),
}));

jest.mock('../../../lib/platform/vapidPublicKey', () => ({
  getVapidPublicKey: () => 'vapid',
  isVapidPublicKeyConfigured: () => true,
}));

jest.mock('../../club/clubStore', () => ({
  useClubStore: () => ({ activeClubId: null }),
}));

jest.mock('../api', () => ({
  countPushSubscribers: jest.fn(),
  getNotificationPrefs: jest.fn(() => new Promise(() => undefined)),
  registerPushToken: jest.fn(),
  updateNotificationPrefs: jest.fn(),
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

function renderScreen() {
  return render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <ThemeProvider>
        <NotificationSettingsScreen />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe('SCR-508 알림 켜기 진입점', () => {
  it('홈 화면에 추가하지 않은 iPhone에서는 토글 대신 3단계 설치 안내를 보여준다', async () => {
    mockGetBrowserContext.mockReturnValue({ kakaoInApp: false, ios: true, standalone: false });
    const { getByText, queryByRole } = await renderScreen();
    expect(getByText('install.ios.title')).toBeTruthy();
    expect(getByText('install.ios.step1')).toBeTruthy();
    expect(getByText('install.ios.step3')).toBeTruthy();
    expect(queryByRole('switch', { name: 'notifications.settings.push' })).toBeNull();
  });

  it('홈 화면 아이콘으로 연 iPhone에서는 알림 토글을 보여준다', async () => {
    mockGetBrowserContext.mockReturnValue({ kakaoInApp: false, ios: true, standalone: true });
    const { getByRole, queryByText } = await renderScreen();
    expect(getByRole('switch', { name: 'notifications.settings.push' })).toBeTruthy();
    expect(queryByText('install.ios.title')).toBeNull();
  });

  it('카카오톡 인앱에서는 외부 브라우저로 열기 버튼을 보여준다', async () => {
    mockGetBrowserContext.mockReturnValue({ kakaoInApp: true, ios: true, standalone: false });
    const { getByRole, queryByRole } = await renderScreen();
    expect(getByRole('button', { name: 'install.kakao.open' })).toBeTruthy();
    expect(queryByRole('switch', { name: 'notifications.settings.push' })).toBeNull();
  });

  it('배드민턴 호출·재알림·초과·수정 알림 토글을 보여준다', async () => {
    mockGetBrowserContext.mockReturnValue({ kakaoInApp: false, ios: false, standalone: true });
    const { getByRole } = await renderScreen();
    expect(getByRole('switch', { name: 'notifications.keys.bm.called' })).toBeTruthy();
    expect(getByRole('switch', { name: 'notifications.keys.bm.recall' })).toBeTruthy();
    expect(getByRole('switch', { name: 'notifications.keys.bm.overtime' })).toBeTruthy();
    expect(getByRole('switch', { name: 'notifications.keys.bm.edited' })).toBeTruthy();
  });

  it('레벨업 알림 토글을 보여준다 (T-050)', async () => {
    mockGetBrowserContext.mockReturnValue({ kakaoInApp: false, ios: false, standalone: true });
    const { getByRole } = await renderScreen();
    expect(getByRole('switch', { name: 'notifications.keys.level.up' })).toBeTruthy();
  });

  it('운영자 참석 변경 알림 토글을 보여준다 (CLU-162)', async () => {
    mockGetBrowserContext.mockReturnValue({ kakaoInApp: false, ios: false, standalone: true });
    const { getByRole } = await renderScreen();
    expect(getByRole('switch', { name: 'notifications.keys.event.rsvp_set_by_admin' })).toBeTruthy();
  });

  it('배지 알림 토글을 보여준다 (T-051)', async () => {
    mockGetBrowserContext.mockReturnValue({ kakaoInApp: false, ios: false, standalone: true });
    const { getByRole } = await renderScreen();
    expect(getByRole('switch', { name: 'notifications.keys.badge.earned' })).toBeTruthy();
  });

  it('조편성 공개 알림 토글을 보여준다 (T-055x)', async () => {
    mockGetBrowserContext.mockReturnValue({ kakaoInApp: false, ios: false, standalone: true });
    const { getByRole } = await renderScreen();
    expect(getByRole('switch', { name: 'notifications.keys.team.revealed' })).toBeTruthy();
  });

  it('로컬 규칙 변경 알림 토글을 보여준다 (T-062)', async () => {
    mockGetBrowserContext.mockReturnValue({ kakaoInApp: false, ios: false, standalone: true });
    const { getByRole } = await renderScreen();
    expect(getByRole('switch', { name: 'notifications.keys.rules.changed' })).toBeTruthy();
  });

  it('회칙 투표·개정 알림 토글을 보여준다 (T-064·T-065)', async () => {
    mockGetBrowserContext.mockReturnValue({ kakaoInApp: false, ios: false, standalone: true });
    const { getByRole } = await renderScreen();
    expect(getByRole('switch', { name: 'notifications.keys.bylaws.vote_opened' })).toBeTruthy();
    expect(getByRole('switch', { name: 'notifications.keys.bylaws.amended' })).toBeTruthy();
  });
});

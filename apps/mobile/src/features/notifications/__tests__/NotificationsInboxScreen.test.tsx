import { render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ThemeProvider } from '../../../ui/theme';
import { NotificationsInboxScreen } from '../screens/NotificationsInboxScreen';

jest.mock('../api', () => ({
  listMyNotifications: jest.fn(async () => [
    {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      key: 'bm.called',
      title_key: 'notif.bm.called.title',
      body_key: 'notif.bm.called.body',
      params: { court_no: 1 },
      deeplink: '/session/s1',
      scheduled_at: new Date().toISOString(),
      read_at: null,
      created_at: new Date().toISOString(),
    },
  ]),
  markNotificationRead: jest.fn(),
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) => {
      if (key === 'notif.bm.called.title') {
        return `${params?.court_no ?? ''}번 코트로 와 주세요`;
      }
      return key;
    },
  }),
}));

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

async function renderScreen() {
  return render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <ThemeProvider>
        <NotificationsInboxScreen />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe('SCR-501 알림함 bm.called', () => {
  it('코트 호출 알림 제목을 보여준다', async () => {
    const { getByRole } = await renderScreen();
    await waitFor(() => {
      expect(getByRole('button', { name: '1번 코트로 와 주세요' })).toBeTruthy();
    });
  });
});

import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { setLocale } from '../../../lib/i18n';
import { ThemeProvider } from '../../../ui/theme';
import { BottomNav } from '../BottomNav';

const mockReplace = jest.fn();

jest.mock('expo-router', () => ({
  router: { replace: (...args: unknown[]) => mockReplace(...args) },
  usePathname: () => '/event/e1',
}));

jest.mock('../useBarCounts', () => ({
  useBarCounts: () => ({ unread: 0, pendingConfirmations: 2 }),
}));

describe('스택 상세 BottomNav (CLU-163)', () => {
  beforeAll(async () => {
    await setLocale('ko');
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('홈 탭이 선택되고 기록 탭에 확인 요청 배지 라벨이 있다', async () => {
    await render(
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 390, height: 844 },
          insets: { top: 0, left: 0, right: 0, bottom: 0 },
        }}
      >
        <ThemeProvider>
          <BottomNav />
        </ThemeProvider>
      </SafeAreaProvider>,
    );

    expect(screen.getByLabelText('하단 탭')).toBeTruthy();
    expect(screen.getByRole('tab', { name: '홈' }).props.accessibilityState).toMatchObject({
      selected: true,
    });
    expect(screen.getByRole('tab', { name: '기록, 확인 요청 2건' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('tab', { name: '클럽' }));
    expect(mockReplace).toHaveBeenCalledWith('/club');
  });
});

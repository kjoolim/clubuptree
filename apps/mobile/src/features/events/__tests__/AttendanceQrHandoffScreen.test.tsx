import { act, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ThemeProvider } from '../../../ui/theme';
import { AttendanceQrHandoffScreen } from '../screens/AttendanceQrHandoffScreen';

const mockCheckIn = jest.fn();
const mockReplace = jest.fn();

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({
    token: 'e1111111-1111-4111-8111-111111111111.1734000000.abcdef',
  }),
  router: {
    back: jest.fn(),
    canGoBack: () => false,
    replace: (...args: unknown[]) => mockReplace(...args),
  },
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

jest.mock('../attendanceApi', () => ({
  checkInQr: (...args: unknown[]) => mockCheckIn(...args),
}));

function wrap(ui: React.ReactElement) {
  return (
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider>{ui}</ThemeProvider>
    </SafeAreaProvider>
  );
}

describe('AttendanceQrHandoffScreen /a/{token}', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCheckIn.mockResolvedValue({ ok: true });
  });

  it('딥링크 토큰으로 바로 출석한다', async () => {
    const screen = await act(async () => render(wrap(<AttendanceQrHandoffScreen />)));
    await waitFor(() =>
      expect(mockCheckIn).toHaveBeenCalledWith(
        'e1111111-1111-4111-8111-111111111111.1734000000.abcdef',
      ),
    );
    expect(await screen.findByText('events.scan.ok')).toBeTruthy();
  });
});

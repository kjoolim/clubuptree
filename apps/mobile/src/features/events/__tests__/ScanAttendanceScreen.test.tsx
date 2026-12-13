import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ThemeProvider } from '../../../ui/theme';
import { ScanAttendanceScreen } from '../screens/ScanAttendanceScreen';

const mockCheckIn = jest.fn();
const mockScan = jest.fn();
const mockBack = jest.fn();
const mockOpenExternal = jest.fn();
const mockGetBrowserContext = jest.fn(() => ({
  kakaoInApp: false,
  ios: false,
  standalone: false,
}));

jest.mock('expo-router', () => ({
  router: {
    back: () => mockBack(),
    canGoBack: () => true,
    replace: jest.fn(),
  },
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

jest.mock('../attendanceApi', () => ({
  checkInQr: (...args: unknown[]) => mockCheckIn(...args),
}));

jest.mock('../../../lib/platform/qrScanner', () => ({
  qrScanner: { scan: (...args: unknown[]) => mockScan(...args) },
}));

jest.mock('../../../lib/platform/LiveQrViewfinder', () => {
  const React = require('react');
  const { View: RNView } = require('react-native');
  return {
    LiveQrViewfinder: ({
      accessibilityLabel,
      onError,
    }: {
      accessibilityLabel: string;
      onError?: (kind: string) => void;
    }) => {
      React.useEffect(() => {
        // 기본: 카메라 없음 안내를 내지 않음
      }, [onError]);
      return React.createElement(RNView, { accessibilityLabel });
    },
  };
});

jest.mock('../../../lib/platform/browserEnv', () => ({
  getBrowserContext: () => mockGetBrowserContext(),
  openInExternalBrowser: () => mockOpenExternal(),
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

describe('SCR-405 ScanAttendanceScreen (T-022a)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCheckIn.mockResolvedValue({ ok: true });
    mockScan.mockResolvedValue(null);
    mockGetBrowserContext.mockReturnValue({
      kakaoInApp: false,
      ios: false,
      standalone: false,
    });
  });

  it('코드를 붙여 넣고 출석한다', async () => {
    const screen = await render(wrap(<ScanAttendanceScreen />));
    expect(screen.getByRole('header', { name: 'events.scan.title' })).toBeTruthy();
    expect(screen.getByLabelText('events.scan.viewfinder')).toBeTruthy();
    await act(async () => {
      fireEvent.changeText(screen.getByLabelText('events.scan.token'), 'token.1.sig');
    });
    await act(async () => {
      fireEvent.press(screen.getByLabelText('events.scan.submit'));
    });
    await waitFor(() => expect(mockCheckIn).toHaveBeenCalledWith('token.1.sig'));
    expect(await screen.findByText('events.scan.ok')).toBeTruthy();
  });

  it('URL형 QR에서도 토큰만 꺼내 출석한다', async () => {
    const screen = await render(wrap(<ScanAttendanceScreen />));
    await act(async () => {
      fireEvent.changeText(
        screen.getByLabelText('events.scan.token'),
        'https://app.example/a/event.99.sig',
      );
    });
    await act(async () => {
      fireEvent.press(screen.getByLabelText('events.scan.submit'));
    });
    await waitFor(() => expect(mockCheckIn).toHaveBeenCalledWith('event.99.sig'));
  });

  it('사진 스캔이 안 되면 붙여넣기 안내를 보여 준다', async () => {
    const screen = await render(wrap(<ScanAttendanceScreen />));
    await act(async () => {
      fireEvent.press(screen.getByLabelText('events.scan.camera'));
    });
    expect(await screen.findByText('events.scan.cameraUnavailable')).toBeTruthy();
    expect(mockCheckIn).not.toHaveBeenCalled();
  });

  it('사진에서 읽은 코드로 바로 출석한다', async () => {
    mockScan.mockResolvedValue('event.99.sig');
    const screen = await render(wrap(<ScanAttendanceScreen />));
    await act(async () => {
      fireEvent.press(screen.getByLabelText('events.scan.camera'));
    });
    await waitFor(() => expect(mockCheckIn).toHaveBeenCalledWith('event.99.sig'));
    expect(await screen.findByText('events.scan.ok')).toBeTruthy();
  });

  it('카톡 인앱이면 외부 브라우저 안내 버튼을 보여 준다', async () => {
    mockGetBrowserContext.mockReturnValue({
      kakaoInApp: true,
      ios: true,
      standalone: false,
    });
    const screen = await render(wrap(<ScanAttendanceScreen />));
    expect(screen.getByLabelText('events.scan.openExternal')).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByLabelText('events.scan.openExternal'));
    });
    expect(mockOpenExternal).toHaveBeenCalled();
  });
});

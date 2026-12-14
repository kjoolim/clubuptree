import { act, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ThemeProvider } from '../../../ui/theme';
import { InstallPromptGate } from '../InstallPromptGate';

const mockGetBrowserContext = jest.fn();
const mockIsInstallable = jest.fn();
const mockLoad = jest.fn();
const mockSave = jest.fn();
const mockCurrent = jest.fn();
const mockUpdateAvailable = { value: false };

jest.mock('../../../lib/platform/browserEnv', () => ({
  getBrowserContext: () => mockGetBrowserContext(),
}));

jest.mock('../../../lib/platform/installPrompt', () => ({
  installPrompt: {
    isInstallable: () => mockIsInstallable(),
    prompt: jest.fn(),
  },
}));

jest.mock('../../../lib/platform/pushRegistrar', () => ({
  pushRegistrar: {
    current: () => mockCurrent(),
    register: jest.fn(),
    unregister: jest.fn(),
  },
}));

jest.mock('../../../lib/pwa/useAppUpdate', () => ({
  useAppUpdate: () => ({
    updateAvailable: mockUpdateAvailable.value,
    applyUpdate: jest.fn(),
  }),
}));

jest.mock('../installPromptStorage', () => ({
  loadInstallPromptState: (...args: unknown[]) => mockLoad(...args),
  saveInstallPromptState: (...args: unknown[]) => mockSave(...args),
  subscribeInstallPromptChange: () => () => undefined,
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const NOW = 1_700_000_000_000;

describe('InstallPromptGate', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: NOW });
    mockUpdateAvailable.value = false;
    mockGetBrowserContext.mockReturnValue({
      kakaoInApp: false,
      ios: true,
      standalone: false,
    });
    mockIsInstallable.mockReturnValue(false);
    mockCurrent.mockResolvedValue(null);
    mockLoad.mockResolvedValue({
      firstRsvpAt: NOW - 1000,
      lastShownAt: null,
      hideUntil: null,
    });
    mockSave.mockResolvedValue(undefined);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  async function renderGate() {
    await render(
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 390, height: 844 },
          insets: { top: 0, left: 0, right: 0, bottom: 0 },
        }}
      >
        <ThemeProvider>
          <InstallPromptGate />
        </ThemeProvider>
      </SafeAreaProvider>,
    );
  }

  it('첫 참석 응답 후 iOS 안내 시트를 띄운다', async () => {
    await renderGate();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'install.prompt.later' })).toBeTruthy(),
    );
    expect(mockSave).toHaveBeenCalled();
  });

  it('카톡 인앱이면 설치 시트를 숨긴다', async () => {
    mockGetBrowserContext.mockReturnValue({
      kakaoInApp: true,
      ios: true,
      standalone: false,
    });
    await renderGate();
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.queryByRole('button', { name: 'install.prompt.later' })).toBeNull();
  });

  it('새 버전 배너가 있으면 시트를 띄우지 않는다 (#175)', async () => {
    mockUpdateAvailable.value = true;
    await renderGate();
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.queryByRole('button', { name: 'install.prompt.later' })).toBeNull();
  });

  it('standalone·구독이면 안내를 숨긴다', async () => {
    mockGetBrowserContext.mockReturnValue({
      kakaoInApp: false,
      ios: true,
      standalone: true,
    });
    mockCurrent.mockResolvedValue({ endpoint: 'x', keys: {} });
    await renderGate();
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.queryByRole('button', { name: 'install.prompt.later' })).toBeNull();
  });
});

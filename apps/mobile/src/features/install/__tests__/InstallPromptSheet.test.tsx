import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ThemeProvider } from '../../../ui/theme';
import { InstallPromptSheet } from '../InstallPromptSheet';

const mockPrompt = jest.fn();
const mockRegister = jest.fn();
const mockRegisterPush = jest.fn();

jest.mock('../../../lib/platform/installPrompt', () => ({
  installPrompt: {
    prompt: (...args: unknown[]) => mockPrompt(...args),
    isInstallable: () => true,
  },
}));

jest.mock('../../../lib/platform/pushRegistrar', () => ({
  pushRegistrar: {
    register: (...args: unknown[]) => mockRegister(...args),
    current: jest.fn(),
    unregister: jest.fn(),
  },
}));

jest.mock('../../notifications/api', () => ({
  registerPushToken: (...args: unknown[]) => mockRegisterPush(...args),
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

async function renderSheet(
  kind: 'android' | 'ios' | 'notify',
  handlers: { onDismiss?: () => void; onPrimaryDone?: () => void } = {},
) {
  await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider>
        <InstallPromptSheet
          visible
          kind={kind}
          onDismiss={handlers.onDismiss ?? jest.fn()}
          onPrimaryDone={handlers.onPrimaryDone ?? jest.fn()}
        />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe('SCR-508 InstallPromptSheet', () => {
  beforeEach(() => {
    mockPrompt.mockReset();
    mockRegister.mockReset();
    mockRegisterPush.mockReset();
  });

  it('Android는 홈 화면 추가가 주 행동이고 사용자 탭에서만 prompt한다', async () => {
    mockPrompt.mockResolvedValue('accepted');
    const onPrimaryDone = jest.fn();
    await renderSheet('android', { onPrimaryDone });
    expect(mockPrompt).not.toHaveBeenCalled();
    fireEvent.press(screen.getByRole('button', { name: 'install.prompt.addHome' }));
    await waitFor(() => expect(mockPrompt).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(onPrimaryDone).toHaveBeenCalled());
  });

  it('알림 켜기는 탭할 때만 권한을 요청한다', async () => {
    mockRegister.mockResolvedValue({
      endpoint: 'https://push.example/1',
      keys: { p256dh: 'a', auth: 'b' },
    });
    mockRegisterPush.mockResolvedValue(undefined);
    const onPrimaryDone = jest.fn();
    await renderSheet('notify', { onPrimaryDone });
    expect(mockRegister).not.toHaveBeenCalled();
    fireEvent.press(screen.getByRole('button', { name: 'install.prompt.enableNotify' }));
    await waitFor(() => expect(mockRegister).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(onPrimaryDone).toHaveBeenCalled());
  });

  it('iOS는 단계 안내와 [다음에]만 보여 주고 자동 권한 요청이 없다', async () => {
    const onDismiss = jest.fn();
    await renderSheet('ios', { onDismiss });
    expect(screen.getByText('install.ios.step1')).toBeTruthy();
    expect(screen.getByText('install.ios.step2')).toBeTruthy();
    expect(screen.getByText('install.ios.step3')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'install.prompt.addHome' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'install.prompt.enableNotify' })).toBeNull();
    expect(mockRegister).not.toHaveBeenCalled();
    fireEvent.press(screen.getByRole('button', { name: 'install.prompt.later' }));
    expect(onDismiss).toHaveBeenCalled();
  });
});

import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import '../../../lib/i18n';
import { setLocale } from '../../../lib/i18n';
import { ThemeProvider } from '../../../ui/theme';
import { AccountDeletionCancelScreen } from '../screens/AccountDeletionCancelScreen';

const mockReplace = jest.fn();
const mockStatus = jest.fn();
const mockCancel = jest.fn();

jest.mock('expo-router', () => ({
  useRouter: () => ({ replace: mockReplace, back: jest.fn() }),
}));

jest.mock('../../account/api', () => ({
  fetchAccountDeletionStatus: () => mockStatus(),
  cancelAccountDeletion: () => mockCancel(),
}));

async function renderScreen() {
  return render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider>
        <AccountDeletionCancelScreen />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe('계정 삭제 취소 화면', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    await setLocale('ko');
    mockStatus.mockResolvedValue({
      status: 'pending',
      scheduled_at: '2026-06-08T00:00:00Z',
    });
    mockCancel.mockResolvedValue(undefined);
  });

  it('초대 링크 다시 만들기 안내를 보여 준다', async () => {
    const { findByText } = await renderScreen();
    expect(await findByText('초대 링크는 다시 만들어 주세요.')).toBeTruthy();
  });

  it('유예 중 취소를 누르면 cancel RPC 후 /me로 간다', async () => {
    const { findByRole } = await renderScreen();
    const btn = await findByRole('button', { name: '삭제 취소' });
    await fireEvent.press(btn);
    await waitFor(() => expect(mockCancel).toHaveBeenCalled());
    expect(mockReplace).toHaveBeenCalledWith('/me');
  });
});

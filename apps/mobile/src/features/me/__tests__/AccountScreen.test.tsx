import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import '../../../lib/i18n';
import { setLocale } from '../../../lib/i18n';
import { ThemeProvider } from '../../../ui/theme';
import { AccountScreen } from '../screens/AccountScreen';

const mockReplace = jest.fn();
const mockBack = jest.fn();
const mockRequest = jest.fn();
const mockExport = jest.fn();
const mockLogout = jest.fn();
const mockSignOut = jest.fn();
const mockClearClub = jest.fn();

jest.mock('expo-router', () => ({
  useRouter: () => ({ replace: mockReplace, back: mockBack, push: jest.fn() }),
}));

jest.mock('../../../lib/auth/AuthContext', () => ({
  useAuth: () => ({
    signOut: mockSignOut,
    user: { id: 'u1' },
  }),
}));

jest.mock('../../account/api', () => ({
  requestAccountDeletion: (...args: unknown[]) => mockRequest(...args),
  exportAccountData: (...args: unknown[]) => mockExport(...args),
}));

jest.mock('../logout', () => ({
  cleanupPushSubscription: jest.fn().mockResolvedValue(undefined),
  logout: (...args: unknown[]) => mockLogout(...args),
}));

jest.mock('../../club/activeClubStorage', () => ({
  clearActiveClubId: (...args: unknown[]) => mockClearClub(...args),
}));

async function renderScreen() {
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
          <AccountScreen />
        </ThemeProvider>
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
}

describe('SCR-506 AccountScreen', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    await setLocale('ko');
    mockRequest.mockResolvedValue({ scheduled_at: '2026-06-08T00:00:00Z' });
    mockExport.mockResolvedValue({ url: 'https://example.test/a.json', expires_at: 'x' });
    mockLogout.mockResolvedValue(undefined);
    mockClearClub.mockResolvedValue(undefined);
  });

  it('계정 삭제 확인 후 요청하고 로그인으로 보낸다', async () => {
    const { getAllByRole } = await renderScreen();
    const deleteButtons = getAllByRole('button', { name: '계정 삭제' });
    await fireEvent.press(deleteButtons[0]!);
    const confirmButtons = getAllByRole('button', { name: '계정 삭제' });
    await fireEvent.press(confirmButtons[confirmButtons.length - 1]!);
    await waitFor(() => expect(mockRequest).toHaveBeenCalled());
    await waitFor(() => expect(mockLogout).toHaveBeenCalled());
    expect(mockClearClub).toHaveBeenCalledWith('u1');
    expect(mockReplace).toHaveBeenCalledWith('/login');
  });

  it('혼자뿐인 클럽이면 함께 삭제 안내를 보여 준다', async () => {
    mockRequest.mockRejectedValueOnce({
      code: 'OWNER_TRANSFER_REQUIRED',
      blockedClubs: [],
      soloClubs: [{ club_id: '11111111-1111-4111-8111-111111111111', name: '혼자골프', solo: true }],
    });
    mockRequest.mockResolvedValueOnce({ scheduled_at: '2026-06-08T00:00:00Z' });
    const { getAllByRole, getByRole, findByText } = await renderScreen();
    const deleteButtons = getAllByRole('button', { name: '계정 삭제' });
    await fireEvent.press(deleteButtons[0]!);
    const confirmButtons = getAllByRole('button', { name: '계정 삭제' });
    await fireEvent.press(confirmButtons[confirmButtons.length - 1]!);
    expect(await findByText('혼자인 클럽도 함께 지울까요?')).toBeTruthy();
    await fireEvent.press(getByRole('button', { name: '클럽도 지우고 삭제' }));
    await waitFor(() =>
      expect(mockRequest).toHaveBeenLastCalledWith(
        expect.objectContaining({ deleteSoloClubs: true }),
      ),
    );
  });

  it('내 데이터 내려받기를 호출한다', async () => {
    const { getByRole, findByText } = await renderScreen();
    await fireEvent.press(getByRole('button', { name: '내 데이터 내려받기' }));
    await waitFor(() => expect(mockExport).toHaveBeenCalled());
    expect(await findByText('파일을 준비했어요')).toBeTruthy();
  });
});

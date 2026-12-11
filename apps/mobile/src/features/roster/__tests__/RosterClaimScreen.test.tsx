import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { setLocale } from '../../../lib/i18n';
import { ThemeProvider } from '../../../ui/theme';
import { RosterClaimScreen } from '../screens/RosterClaimScreen';

const mockPreview = jest.fn();
const mockClaim = jest.fn();
const mockReplace = jest.fn();
const mockRemember = jest.fn();

const authState = {
  ready: true,
  user: { id: 'd4444444-4444-4444-8444-444444444444' } as { id: string } | null,
  rememberReturnTo: (...args: unknown[]) => mockRemember(...args),
};

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ token: 'fixed-token' }),
  useRouter: () => ({ replace: (...args: unknown[]) => mockReplace(...args) }),
}));

jest.mock('../../../lib/auth/AuthContext', () => ({
  useAuth: () => authState,
}));

jest.mock('../api', () => ({
  previewRosterClaim: (...args: unknown[]) => mockPreview(...args),
  claimRosterMember: (...args: unknown[]) => mockClaim(...args),
}));

async function renderScreen() {
  await render(
    <ThemeProvider>
      <RosterClaimScreen />
    </ThemeProvider>,
  );
}

describe('SCR-432 RosterClaimScreen (T-019a)', () => {
  beforeAll(async () => {
    await setLocale('ko');
  });

  beforeEach(() => {
    jest.clearAllMocks();
    authState.ready = true;
    authState.user = { id: 'd4444444-4444-4444-8444-444444444444' };
    mockPreview.mockResolvedValue({
      club_id: 'c1111111-1111-4111-8111-111111111111',
      club_name: '위시티 자이 굿샷',
      member_name: '권명부',
      expires_at: '2099-01-01T00:00:00+00:00',
    });
    mockClaim.mockResolvedValue({
      club_id: 'c1111111-1111-4111-8111-111111111111',
      merged: true,
    });
  });

  it('미리보기를 보여주고 확인하면 병합한다', async () => {
    await renderScreen();
    expect(await screen.findByText('이 기록이 내 것이 맞나요?')).toBeTruthy();
    expect(screen.getByText(/위시티 자이 굿샷의 권명부/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: '네, 내 것이 맞아요' }));
    await waitFor(() => expect(mockClaim).toHaveBeenCalledWith('fixed-token'));
    expect(mockReplace).toHaveBeenCalledWith('/home');
  });

  it('로그인하지 않았으면 로그인으로 보낸다', async () => {
    authState.user = null;
    await renderScreen();
    await waitFor(() =>
      expect(mockRemember).toHaveBeenCalledWith('/roster/claim/fixed-token'),
    );
    expect(mockReplace).toHaveBeenCalledWith('/login');
  });

  it('잘못된 링크면 안내한다', async () => {
    mockPreview.mockRejectedValue(new Error('ROSTER_CLAIM_INVALID'));
    await renderScreen();
    expect(await screen.findByText('연결 링크가 유효하지 않아요')).toBeTruthy();
  });
});

import { fireEvent, render, waitFor } from '@testing-library/react-native';

import { ThemeProvider } from '../../../ui/theme';
import { InviteLandingScreen } from '../screens/InviteLandingScreen';

const mockPreviewInvite = jest.fn();
const mockRememberReturnTo = jest.fn();
const mockPush = jest.fn();

jest.mock('../api', () => ({
  previewInvite: (...args: unknown[]) => mockPreviewInvite(...args),
}));

jest.mock('../../../lib/auth/AuthContext', () => ({
  useAuth: () => ({
    session: null,
    rememberReturnTo: mockRememberReturnTo,
  }),
}));

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, replace: jest.fn() }),
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

describe('TC-APP-INV-02 InviteLandingScreen', () => {
  beforeEach(() => {
    mockPreviewInvite.mockReset();
    mockRememberReturnTo.mockReset();
    mockPush.mockReset();
  });

  it('미리보기 후 비로그인 시 returnTo를 남기고 로그인으로 보낸다', async () => {
    mockPreviewInvite.mockResolvedValue({
      code: 'AB2CD3',
      club: { id: 'c1111111-1111-4111-8111-111111111111', name: '굿샷', sport: 'golf' },
      member_count: 3,
      requires_bylaw_consent: false,
      require_real_name: false,
      join_mode: 'auto',
    });

    const screen = await render(
      <ThemeProvider>
        <InviteLandingScreen code="AB2CD3" />
      </ThemeProvider>,
    );

    await waitFor(() => expect(screen.getByText('굿샷')).toBeTruthy());
    fireEvent.press(screen.getByLabelText('invites.landing.loginThenJoin'));
    expect(mockRememberReturnTo).toHaveBeenCalledWith('/invite/AB2CD3');
    expect(mockPush).toHaveBeenCalled();
  });
});

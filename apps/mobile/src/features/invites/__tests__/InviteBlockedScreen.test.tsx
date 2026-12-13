import { fireEvent, render, screen } from '@testing-library/react-native';

import { ThemeProvider } from '../../../ui/theme';
import { InviteBlockedScreen } from '../screens/InviteBlockedScreen';

const mockReplace = jest.fn();

jest.mock('expo-router', () => ({
  useRouter: () => ({ replace: mockReplace, push: jest.fn() }),
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, vars?: { code?: string }) =>
      vars?.code ? `${key}:${vars.code}` : key,
  }),
}));

describe('TC-APP-INV-03 InviteBlockedScreen (SCR-011)', () => {
  beforeEach(() => mockReplace.mockReset());

  it('만료·폐기 문구를 보여 준다', async () => {
    await render(
      <ThemeProvider>
        <InviteBlockedScreen code="AB12CD" reason="invalid" />
      </ThemeProvider>,
    );
    expect(screen.getByText('invites.blocked.invalidTitle')).toBeTruthy();
    expect(screen.getByLabelText('invites.blocked.invalidBody')).toBeTruthy();
    expect(screen.getByText('invites.blocked.codeHint:AB12CD')).toBeTruthy();
  });

  it('재가입 불가 문구를 보여 준다', async () => {
    await render(
      <ThemeProvider>
        <InviteBlockedScreen code="AB12CD" reason="blocked" />
      </ThemeProvider>,
    );
    expect(screen.getByText('invites.blocked.rejoinTitle')).toBeTruthy();
    expect(screen.getByLabelText('invites.blocked.rejoinBody')).toBeTruthy();
  });

  it('처음으로 누르면 로그인으로 간다', async () => {
    await render(
      <ThemeProvider>
        <InviteBlockedScreen code="AB12CD" reason="invalid" />
      </ThemeProvider>,
    );
    fireEvent.press(screen.getByLabelText('invites.blocked.home'));
    expect(mockReplace).toHaveBeenCalledWith('/login');
  });
});

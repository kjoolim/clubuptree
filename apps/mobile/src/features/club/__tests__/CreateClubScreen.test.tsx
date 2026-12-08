import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

import { ThemeProvider } from '../../../ui/theme';
import { CreateClubScreen } from '../screens/CreateClubScreen';

const mockCreateClub = jest.fn();
const mockReplace = jest.fn();

jest.mock('../api', () => ({
  createClub: (...args: unknown[]) => mockCreateClub(...args),
}));

jest.mock('expo-router', () => ({
  useRouter: () => ({ replace: mockReplace, push: jest.fn() }),
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

describe('TC-APP-CLUB-02 CreateClubScreen', () => {
  beforeEach(() => {
    mockCreateClub.mockReset();
    mockReplace.mockReset();
  });

  it('운영 설정 건너뛰기로 클럽을 만든다', async () => {
    mockCreateClub.mockResolvedValue('c1111111-1111-4111-8111-111111111111');
    const screen = await render(
      <ThemeProvider>
        <CreateClubScreen />
      </ThemeProvider>,
    );

    await act(async () => {
      fireEvent.changeText(screen.getByLabelText('club.create.name'), '테스트클럽');
    });

    await waitFor(() => {
      expect(screen.getByLabelText('club.create.next').props.accessibilityState?.disabled).toBe(
        false,
      );
    });

    await act(async () => {
      fireEvent.press(screen.getByLabelText('club.create.next'));
    });
    await act(async () => {
      fireEvent.press(screen.getByLabelText('club.create.next'));
    });
    await act(async () => {
      fireEvent.press(screen.getByLabelText('club.create.skipOps'));
    });

    await waitFor(() => {
      expect(mockCreateClub).toHaveBeenCalledWith(
        expect.objectContaining({
          name: '테스트클럽',
          setup: null,
        }),
      );
    });
  });
});

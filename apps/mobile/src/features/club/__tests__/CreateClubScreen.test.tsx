import { act, fireEvent, render } from '@testing-library/react-native';

import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ThemeProvider } from '../../../ui/theme';
import { useClubStore } from '../clubStore';
import { CreateClubScreen } from '../screens/CreateClubScreen';

const mockCreateClub = jest.fn();
const mockReplace = jest.fn();

jest.mock('../api', () => ({
  createClub: (...args: unknown[]) => mockCreateClub(...args),
}));

jest.mock('../../../lib/auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1111111-1111-4111-8111-111111111111' } }),
}));

jest.mock('expo-router', () => ({
  useRouter: () => ({ replace: mockReplace, push: jest.fn() }),
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

describe('TC-APP-CLUB-02 CreateClubScreen', () => {
  beforeEach(() => {
    mockCreateClub.mockReset();
    mockReplace.mockReset();
  });

  it(
    '운영 설정 건너뛰기로 클럽을 만든다',
    async () => {
      mockCreateClub.mockResolvedValue('c1111111-1111-4111-8111-111111111111');
      const screen = await render(
        <SafeAreaProvider initialMetrics={METRICS}>
          <ThemeProvider>
            <CreateClubScreen />
          </ThemeProvider>
        </SafeAreaProvider>,
      );

      await act(async () => {
        fireEvent.changeText(screen.getByLabelText('club.create.name'), '테스트클럽');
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

      expect(mockCreateClub).toHaveBeenCalledWith(
        expect.objectContaining({
          name: '테스트클럽',
          setup: null,
        }),
      );
      expect(useClubStore.getState().activeClubId).toBe('c1111111-1111-4111-8111-111111111111');
      expect(useClubStore.getState().clubs).toContainEqual(
        expect.objectContaining({ name: '테스트클럽', role: 'owner' }),
      );
      expect(mockReplace).toHaveBeenCalledWith('/home?clubId=c1111111-1111-4111-8111-111111111111');
    },
    15000,
  );
});

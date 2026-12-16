import { render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { setLocale } from '../../../lib/i18n';
import { ThemeProvider } from '../../../ui/theme';
import { useClubStore } from '../clubStore';
import { MembersScreen } from '../screens/MembersScreen';

const CLUB = 'c1111111-1111-4111-8111-111111111111';
const JOINED = 'u2222222-2222-4222-8222-222222222222';
const ROSTER = 'u3333333-3333-4333-8333-333333333333';

const mockListMembers = jest.fn();

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    router: { push: jest.fn(), canGoBack: () => true, back: jest.fn(), replace: jest.fn() },
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
  };
});

jest.mock('../membersApi', () => ({
  listClubMembers: (...args: unknown[]) => mockListMembers(...args),
}));

describe('SCR-406 MembersScreen', () => {
  beforeAll(async () => {
    await setLocale('ko');
  });

  beforeEach(() => {
    jest.clearAllMocks();
    useClubStore.setState({
      activeClubId: CLUB,
      clubs: [{ id: CLUB, name: '굿샷', sport: 'golf', role: 'admin', level: 1 }],
    });
    mockListMembers.mockResolvedValue([
      {
        user_id: JOINED,
        role: 'member',
        level: 2,
        is_facilitator: false,
        name: '정현우',
        avatar_path: null,
        is_placeholder: false,
      },
      {
        user_id: ROSTER,
        role: 'member',
        level: 1,
        is_facilitator: false,
        name: '권명부',
        avatar_path: null,
        is_placeholder: true,
      },
    ]);
  });

  it('활성 회원 전원과 명부 회원의 앱 미가입 배지를 보여 준다', async () => {
    await render(
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 390, height: 844 },
          insets: { top: 0, left: 0, right: 0, bottom: 0 },
        }}
      >
        <ThemeProvider>
          <MembersScreen />
        </ThemeProvider>
      </SafeAreaProvider>,
    );

    expect(await screen.findByRole('button', { name: '정현우, 회원' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '권명부, 앱 미가입, 회원' })).toBeTruthy();
    expect(screen.getByText('앱 미가입')).toBeTruthy();
    expect(mockListMembers).toHaveBeenCalledWith(CLUB);
  });
});

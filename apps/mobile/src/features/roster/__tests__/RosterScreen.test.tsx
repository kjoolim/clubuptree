import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { setLocale } from '../../../lib/i18n';
import { ThemeProvider } from '../../../ui/theme';
import { useClubStore } from '../../club/clubStore';
import { RosterScreen } from '../screens/RosterScreen';

const CLUB = 'c1111111-1111-4111-8111-111111111111';
const ROSTER = 'e5555555-5555-4555-8555-555555555555';

const mockList = jest.fn();
const mockCreateLink = jest.fn();
const mockRosterAdd = jest.fn();

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    router: { canGoBack: () => true, back: jest.fn(), replace: jest.fn() },
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
  };
});

jest.mock('../../../lib/platform/shareImage', () => ({
  shareText: jest.fn(),
}));

jest.mock('../api', () => ({
  listRosterMembers: (...args: unknown[]) => mockList(...args),
  createRosterLink: (...args: unknown[]) => mockCreateLink(...args),
  rosterAdd: (...args: unknown[]) => mockRosterAdd(...args),
}));

const mockShare = jest.requireMock('../../../lib/platform/shareImage').shareText as jest.Mock;

function setRole(role: 'owner' | 'admin' | 'member') {
  useClubStore.setState({
    activeClubId: CLUB,
    clubs: [{ id: CLUB, name: '위시티 자이 굿샷', sport: 'golf', role, level: 1 }],
  });
}

async function renderScreen() {
  await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider>
        <RosterScreen />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe('SCR-431 RosterScreen (T-019a)', () => {
  beforeAll(async () => {
    await setLocale('ko');
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockList.mockResolvedValue([
      {
        user_id: ROSTER,
        name: '권명부',
        birth_year: 1962,
        gender: 'male',
        joined_year: 2010,
      },
    ]);
    mockCreateLink.mockResolvedValue({
      id: 'f6666666-6666-4666-8666-666666666666',
      url: '/roster/claim/tok123',
    });
    mockShare.mockResolvedValue('copied');
  });

  it('명부 회원 행에서 계정 연결 링크를 만들고 공유한다', async () => {
    setRole('owner');
    await renderScreen();
    expect(await screen.findByRole('header', { name: '명부 회원 1명' })).toBeTruthy();
    expect(screen.getByText('권명부')).toBeTruthy();
    expect(screen.getByText('명부')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: '권명부 계정 연결 링크 보내기' }));
    await waitFor(() => expect(mockCreateLink).toHaveBeenCalledWith(CLUB, ROSTER));
    await waitFor(() =>
      expect(mockShare).toHaveBeenCalledWith(
        '위시티 자이 굿샷 계정 연결',
        expect.stringContaining('/roster/claim/tok123'),
      ),
    );
    expect(await screen.findByText('연결 링크를 복사했어요')).toBeTruthy();
  });

  it('일반 회원에게는 권한 없음을 알린다', async () => {
    setRole('member');
    await renderScreen();
    expect(await screen.findByText('명부 회원은 운영진만 관리할 수 있어요')).toBeTruthy();
    expect(mockList).not.toHaveBeenCalled();
  });
});

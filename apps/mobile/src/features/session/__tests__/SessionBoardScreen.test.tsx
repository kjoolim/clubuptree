import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { setLocale } from '../../../lib/i18n';
import { ThemeProvider } from '../../../ui/theme';
import { useClubStore } from '../../club/clubStore';
import { SessionBoardScreen } from '../screens/SessionBoardScreen';

const SID = 's0000000-0000-4000-8000-000000000001';
const ME = 'a0000000-0000-4000-8000-000000000001';
const CLUB = 'c0000000-0000-4000-8000-000000000001';

const mockLoad = jest.fn();
const mockCheckIn = jest.fn();
const mockSubscribe = jest.fn(() => ({ close: jest.fn() }));
const mockPush = jest.fn();

jest.mock('expo-router', () => ({
  router: {
    back: jest.fn(),
    canGoBack: () => true,
    push: (...a: unknown[]) => mockPush(...a),
    replace: jest.fn(),
  },
  useLocalSearchParams: () => ({ id: SID }),
}));

jest.mock('../../../lib/env', () => ({
  getSiteUrl: () => 'https://app.example',
}));

jest.mock('../../../lib/auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: ME } }),
}));

jest.mock('../api', () => ({
  loadBoard: (...a: unknown[]) => mockLoad(...a),
  checkIn: (...a: unknown[]) => mockCheckIn(...a),
  checkOut: jest.fn(),
  setResting: jest.fn(),
  enqueue: jest.fn(),
  leaveQueue: jest.fn(),
  clearCourt: jest.fn(),
  closeSession: jest.fn(),
  adminBlockCourt: jest.fn(),
  getSessionRecap: jest.fn(async () => ({ players: [], frequent_pairs: [] })),
  subscribeBoardChannel: (...a: unknown[]) =>
    (mockSubscribe as (...args: unknown[]) => { close: jest.Mock })(...a),
}));

function wrap(ui: ReactElement) {
  return (
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider>{ui}</ThemeProvider>
    </SafeAreaProvider>
  );
}

describe('SessionBoardScreen SCR-610', () => {
  beforeAll(async () => {
    await setLocale('ko');
  });

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    useClubStore.setState({
      hydrated: true,
      activeClubId: CLUB,
      clubs: [{ id: CLUB, name: '배드민턴', sport: 'badminton', role: 'member', level: 1 }],
    });
    mockLoad.mockResolvedValue({
      session: {
        id: SID,
        club_id: CLUB,
        event_id: null,
        status: 'open',
        courts: [
          { no: 1, label: '1번', blocked: false },
          { no: 2, label: '2번', blocked: false },
        ],
        default_format: { id: 'f', label: '25점 1게임', points: 25, games_to_win: 1 },
        rules: {
          queue_modes: ['solo', 'pair', 'four'],
          max_grade_gap: 1,
          max_consecutive: 2,
          call_timeout_min: 5,
          game_overtime_min: 30,
          auto_close_hours: 2,
          require_score: true,
        },
        display_token: 'tok',
        kiosk_enabled: false,
        state_version: 0,
        opened_at: '2026-12-13T00:00:00.000Z',
        closed_at: null,
        locked_at: null,
      },
      players: [],
      queue: [],
      games: [],
      finished: [],
      eventTitle: '목요 정기 운동',
      grades: {},
      names: {},
    });
    mockCheckIn.mockResolvedValue(undefined);
  });

  it('목업 영역: 코트·대기·체크인 버튼을 보여 준다', async () => {
    render(wrap(<SessionBoardScreen />));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '체크인' })).toBeTruthy();
    });
    expect(screen.getAllByText(/대기/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/코트/).length).toBeGreaterThan(0);
    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: '체크인' }));
    });
    await waitFor(() => expect(mockCheckIn).toHaveBeenCalledWith(SID));
  });

  it('큰 화면을 누르면 /display/{token}으로 간다', async () => {
    render(wrap(<SessionBoardScreen />));
    await waitFor(() => screen.getByRole('button', { name: '큰 화면' }));
    fireEvent.press(screen.getByRole('button', { name: '큰 화면' }));
    expect(mockPush).toHaveBeenCalledWith('/display/tok');
  });
});

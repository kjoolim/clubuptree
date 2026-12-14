import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { setLocale } from '../../../lib/i18n';
import { ThemeProvider } from '../../../ui/theme';
import { useClubStore } from '../../club/clubStore';
import { HoleByHoleScreen } from '../screens/HoleByHoleScreen';

const MATCH = 'm1111111-1111-4111-8111-111111111111';
const CLUB = 'c1111111-1111-4111-8111-111111111111';
const ME = 'a0000000-0000-4000-8000-000000000001';
const U2 = 'a0000000-0000-4000-8000-000000000002';
const FRONT = '3e4fe0c3-9488-46dd-bed9-6d2ac6ffa3bb';

const mockGetMatch = jest.fn();
const mockGolfRound = jest.fn();
const mockCoursePars = jest.fn();
const mockGolfScores = jest.fn();
const mockParts = jest.fn();
const mockMembers = jest.fn();
const mockEdit = jest.fn();
const mockEnqueue = jest.fn();
const mockRemove = jest.fn();
const mockFlush = jest.fn();

jest.mock('expo-router', () => ({
  router: { replace: jest.fn(), canGoBack: () => true, back: jest.fn() },
  useLocalSearchParams: () => ({ id: MATCH }),
}));

jest.mock('../../../lib/auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: ME } }),
}));

jest.mock('../../../lib/platform', () => ({
  useOnline: () => ({ isOnline: true }),
}));

jest.mock('../../sync/appOutbox', () => ({
  useAppOutbox: () => ({
    enqueue: (...a: unknown[]) => mockEnqueue(...a),
    outbox: { remove: (...a: unknown[]) => mockRemove(...a) },
    flush: (...a: unknown[]) => mockFlush(...a),
  }),
}));

jest.mock('../api', () => ({
  getMatch: (...a: unknown[]) => mockGetMatch(...a),
  getGolfRound: (...a: unknown[]) => mockGolfRound(...a),
  getCourseHolePars: (...a: unknown[]) => mockCoursePars(...a),
  listGolfScores: (...a: unknown[]) => mockGolfScores(...a),
  listMatchParticipants: (...a: unknown[]) => mockParts(...a),
  editGolfScores: (...a: unknown[]) => mockEdit(...a),
}));

jest.mock('../../club/membersApi', () => ({
  listClubMembers: (...a: unknown[]) => mockMembers(...a),
}));

const PARS9 = [4, 4, 3, 5, 4, 4, 3, 4, 5];

async function renderScreen(role: 'member' | 'admin' = 'member') {
  useClubStore.setState({
    activeClubId: CLUB,
    clubs: [{ id: CLUB, name: '굿샷', sport: 'golf', role, level: 1 }],
  });
  return render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider>
        <HoleByHoleScreen />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe('CLU-180 홀별 입력', () => {
  beforeAll(async () => {
    await setLocale('ko');
  });

  beforeEach(() => {
    jest.useFakeTimers();
    mockGetMatch.mockReset();
    mockGolfRound.mockReset();
    mockCoursePars.mockReset();
    mockGolfScores.mockReset();
    mockParts.mockReset();
    mockMembers.mockReset();
    mockEdit.mockReset().mockResolvedValue(undefined);
    mockEnqueue.mockReset().mockResolvedValue({ id: 'k' });
    mockRemove.mockReset().mockResolvedValue(undefined);
    mockFlush.mockReset().mockResolvedValue(undefined);
    mockMembers.mockResolvedValue([
      { user_id: ME, role: 'member', level: 1, is_facilitator: false, name: '김운영' },
      { user_id: U2, role: 'member', level: 1, is_facilitator: false, name: '박정훈' },
    ]);
    mockParts.mockResolvedValue([
      { match_id: MATCH, user_id: ME, side: 1, result: null },
      { match_id: MATCH, user_id: U2, side: 1, result: null },
    ]);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('파가 없으면 운영진 요청 안내를 보인다', async () => {
    mockGetMatch.mockResolvedValue({
      id: MATCH,
      club_id: CLUB,
      sport: 'golf',
      status: 'pending',
      played_at: '2026-12-19T22:30:00.000Z',
      entered_by: ME,
      auto_confirm_at: null,
      confirmed_at: null,
    });
    mockGolfRound.mockResolvedValue({
      round_kind: 'field',
      course_name: '이름만 코스',
      holes: 9,
      par: 36,
      hole_pars: null,
      front_course_id: FRONT,
    });
    mockGolfScores.mockResolvedValue([{ user_id: ME, gross: 42 }]);
    mockCoursePars.mockResolvedValue({
      front: null,
      back: null,
      frontName: null,
      backName: null,
    });

    await renderScreen();
    expect(await screen.findByRole('header', { name: '홀별 입력' })).toBeTruthy();
    expect(screen.getByText('홀별 파가 없어요. 운영진에게 요청해 주세요')).toBeTruthy();
    expect(screen.getByRole('button', { name: '경기 상세로' })).toBeTruthy();
  });

  it('홀 스트립·플레이어 카드·빠른 버튼으로 타수를 바꾸고 자동 저장한다', async () => {
    const mine = [4, 4, 3, 5, 4, 4, 3, 4, 5];
    mockGetMatch.mockResolvedValue({
      id: MATCH,
      club_id: CLUB,
      sport: 'golf',
      status: 'pending',
      played_at: '2026-12-19T22:30:00.000Z',
      entered_by: ME,
      auto_confirm_at: null,
      confirmed_at: null,
    });
    mockGolfRound.mockResolvedValue({
      round_kind: 'field',
      course_name: '레이크',
      holes: 9,
      par: 36,
      hole_pars: PARS9,
      front_course_id: FRONT,
    });
    mockGolfScores.mockResolvedValue([
      { user_id: ME, gross: 36, hole_scores: mine },
      { user_id: U2, gross: 40, hole_scores: [5, 5, 4, 5, 4, 5, 4, 4, 4] },
    ]);
    mockCoursePars.mockResolvedValue({
      front: PARS9,
      back: null,
      frontName: '레이크',
      backName: null,
    });

    await renderScreen();
    expect(await screen.findByRole('tab', { name: '1홀' })).toBeTruthy();
    expect(screen.getByRole('header', { name: '1홀' })).toBeTruthy();
    expect(screen.getByLabelText('나 타수')).toBeTruthy();
    expect(screen.getByLabelText('박정훈 타수')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: '나 버디' }));
    expect(screen.getByLabelText('나 3타')).toBeTruthy();

    await act(async () => {
      jest.advanceTimersByTime(500);
    });
    await waitFor(() => expect(mockEdit).toHaveBeenCalled());
    const scores = mockEdit.mock.calls[0]![1] as { user_id: string; gross: number; hole_scores: number[] }[];
    const meRow = scores.find((s) => s.user_id === ME)!;
    expect(meRow.hole_scores[0]).toBe(3);
    expect(meRow.gross).toBe(35);

    await fireEvent.press(screen.getByRole('tab', { name: '3홀' }));
    expect(screen.getByRole('header', { name: '3홀' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '다음 홀' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '이전 홀' })).toBeTruthy();
  });

  it('합계만 있던 기록은 홀 합이 맞을 때까지 저장하지 않는다', async () => {
    mockGetMatch.mockResolvedValue({
      id: MATCH,
      club_id: CLUB,
      sport: 'golf',
      status: 'pending',
      played_at: '2026-12-19T22:30:00.000Z',
      entered_by: ME,
      auto_confirm_at: null,
      confirmed_at: null,
    });
    mockGolfRound.mockResolvedValue({
      round_kind: 'field',
      course_name: '레이크',
      holes: 9,
      par: 36,
      hole_pars: PARS9,
      front_course_id: FRONT,
    });
    mockGolfScores.mockResolvedValue([{ user_id: ME, gross: 40 }]);
    mockCoursePars.mockResolvedValue({
      front: PARS9,
      back: null,
      frontName: '레이크',
      backName: null,
    });

    await renderScreen();
    expect(await screen.findByText('홀 합이 기록된 합계와 달라요. 맞춰 주세요')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: '나 1타 더하기' }));
    await act(async () => {
      jest.advanceTimersByTime(500);
    });
    expect(mockEdit).not.toHaveBeenCalled();
  });
});

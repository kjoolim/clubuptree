import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { setLocale } from '../../../lib/i18n';
import { ThemeProvider } from '../../../ui/theme';
import { useClubStore } from '../../club/clubStore';
import { MatchDetailScreen } from '../screens/MatchDetailScreen';

const MATCH = 'm1111111-1111-4111-8111-111111111111';
const CLUB = 'c1111111-1111-4111-8111-111111111111';
const ME = 'a0000000-0000-4000-8000-000000000001';
const U2 = 'a0000000-0000-4000-8000-000000000002';

const mockBack = jest.fn();
const mockGetMatch = jest.fn();
const mockParts = jest.fn();
const mockSets = jest.fn();
const mockGolfRound = jest.fn();
const mockGolfScores = jest.fn();
const mockCoursePars = jest.fn();
const mockDispute = jest.fn();
const mockMembers = jest.fn();

jest.mock('expo-router', () => ({
  router: { back: (...a: unknown[]) => mockBack(...a), canGoBack: () => true, push: jest.fn() },
  useLocalSearchParams: () => ({ id: MATCH }),
}));

jest.mock('../../../lib/datetime', () => {
  const actual = jest.requireActual('../../../lib/datetime');
  return { ...actual, deviceTimeZone: () => 'Asia/Seoul' };
});

jest.mock('../api', () => ({
  getMatch: (...a: unknown[]) => mockGetMatch(...a),
  listMatchParticipants: (...a: unknown[]) => mockParts(...a),
  listJokguSets: (...a: unknown[]) => mockSets(...a),
  getGolfRound: (...a: unknown[]) => mockGolfRound(...a),
  listGolfScores: (...a: unknown[]) => mockGolfScores(...a),
  getCourseHolePars: (...a: unknown[]) => mockCoursePars(...a),
  getOpenDispute: (...a: unknown[]) => mockDispute(...a),
  confirmMatch: jest.fn(),
  disputeMatch: jest.fn(),
  editConfirmedMatch: jest.fn(),
  editGolfScores: jest.fn(),
  voidMatch: jest.fn(),
}));

jest.mock('../../club/membersApi', () => ({
  listClubMembers: (...a: unknown[]) => mockMembers(...a),
}));

jest.mock('../../../lib/auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: ME } }),
}));

async function renderScreen() {
  useClubStore.setState({
    activeClubId: CLUB,
    clubs: [{ id: CLUB, name: '굿샷', sport: 'golf', role: 'member', level: 1 }],
  });
  return render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider>
        <MatchDetailScreen />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe('SCR-204 경기 상세', () => {
  beforeAll(async () => {
    await setLocale('ko');
  });

  beforeEach(() => {
    mockBack.mockReset();
    mockGetMatch.mockReset();
    mockParts.mockReset().mockResolvedValue([]);
    mockSets.mockReset().mockResolvedValue([]);
    mockGolfRound.mockReset().mockResolvedValue(null);
    mockGolfScores.mockReset().mockResolvedValue([]);
    mockCoursePars.mockReset().mockResolvedValue({
      front: null,
      back: null,
      frontName: null,
      backName: null,
    });
    mockDispute.mockReset().mockResolvedValue(null);
    mockMembers.mockReset().mockResolvedValue([
      { user_id: ME, role: 'member', level: 1, is_facilitator: false, name: '김운영' },
      { user_id: U2, role: 'member', level: 1, is_facilitator: false, name: '박정훈' },
    ]);
  });

  it('골프면 코스·타수·+/-·라운드 날짜를 보이고 족구 점수 형식은 숨긴다', async () => {
    mockGetMatch.mockResolvedValue({
      id: MATCH,
      club_id: CLUB,
      sport: 'golf',
      status: 'confirmed',
      played_at: '2026-12-19T22:30:00.000Z',
      entered_by: ME,
      auto_confirm_at: null,
      confirmed_at: '2026-12-19T23:00:00.000Z',
    });
    mockParts.mockResolvedValue([
      { match_id: MATCH, user_id: ME, side: 1, result: null },
      { match_id: MATCH, user_id: U2, side: 1, result: null },
    ]);
    mockGolfRound.mockResolvedValue({
      round_kind: 'screen',
      course_name: '골프존 식사점',
      holes: 18,
      par: 72,
    });
    mockGolfScores.mockResolvedValue([
      { user_id: ME, gross: 90 },
      { user_id: U2, gross: 82 },
    ]);

    await renderScreen();
    // T-213 리프레시: 섹션 라벨(종류·날짜) · 코스 제목 · 큰 타수 · 동반자 줄
    expect(await screen.findByText('스크린 · 12월 20일 (일)')).toBeTruthy();
    expect(screen.getByRole('header', { name: '골프존 식사점' })).toBeTruthy();
    expect(screen.getByText('골프존 식사점 · 18홀 · 파 72')).toBeTruthy();
    expect(screen.getByText('확정')).toBeTruthy();
    expect(screen.getByText('나')).toBeTruthy();
    expect(screen.getByText('박정훈 82타 · +10')).toBeTruthy();
    expect(screen.getByText('나 90타 · +18')).toBeTruthy();
    expect(screen.getByLabelText('나, 90타, +18')).toBeTruthy();
    expect(screen.queryByText(/0 : 0/)).toBeNull();
    expect(screen.queryByText(/1팀/)).toBeNull();
    expect(screen.getByRole('button', { name: '뒤로' })).toBeTruthy();
  });

  it('족구면 세트 점수와 팀 인원을 보인다', async () => {
    mockGetMatch.mockResolvedValue({
      id: MATCH,
      club_id: CLUB,
      sport: 'jokgu',
      status: 'confirmed',
      played_at: '2026-12-19T22:30:00.000Z',
      entered_by: ME,
      auto_confirm_at: null,
      confirmed_at: null,
    });
    mockParts.mockResolvedValue([
      { match_id: MATCH, user_id: ME, side: 1, result: null },
      { match_id: MATCH, user_id: U2, side: 2, result: null },
    ]);
    mockSets.mockResolvedValue([
      { match_id: MATCH, set_no: 1, side1: 15, side2: 10 },
      { match_id: MATCH, set_no: 2, side1: 15, side2: 12 },
    ]);

    await renderScreen();
    expect(await screen.findByText('2 : 0')).toBeTruthy();
    expect(screen.getByText(/1팀 1명/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: '뒤로' }));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
  });

  it('필드 18홀 확정: 코스 파 조회 실패해도 전체 에러 배너 없이 내용·수정 진입이 된다', async () => {
    useClubStore.setState({
      activeClubId: CLUB,
      clubs: [{ id: CLUB, name: '굿샷', sport: 'golf', role: 'admin', level: 1 }],
    });
    mockGetMatch.mockResolvedValue({
      id: MATCH,
      club_id: CLUB,
      sport: 'golf',
      status: 'confirmed',
      played_at: '2026-12-19T22:30:00.000Z',
      entered_by: ME,
      auto_confirm_at: null,
      confirmed_at: '2026-12-19T23:00:00.000Z',
    });
    mockParts.mockResolvedValue([{ match_id: MATCH, user_id: ME, side: 1, result: null }]);
    mockGolfRound.mockResolvedValue({
      round_kind: 'field',
      course_name: '세종레이캐슬골프&리조트 · 테스트A/테스트B',
      holes: 18,
      par: 72,
      front_course_id: '3e4fe0c3-9488-46dd-bed9-6d2ac6ffa3bb',
      back_course_id: '6a6532e6-718c-4bf3-8eac-02916dfad799',
    });
    mockGolfScores.mockResolvedValue([{ user_id: ME, gross: 88 }]);
    mockCoursePars.mockRejectedValue(new Error('course pars'));

    await render(
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 390, height: 844 },
          insets: { top: 0, left: 0, right: 0, bottom: 0 },
        }}
      >
        <ThemeProvider>
          <MatchDetailScreen />
        </ThemeProvider>
      </SafeAreaProvider>,
    );

    expect(await screen.findByRole('header', { name: '세종레이캐슬골프&리조트 · 테스트A/테스트B' })).toBeTruthy();
    expect(screen.getByText('필드 · 12월 20일 (일)')).toBeTruthy();
    expect(screen.queryByText('경기를 불러오지 못했어요')).toBeNull();
    expect(await screen.findByText('코스 파 정보를 불러오지 못했어요. 스코어는 그대로 볼 수 있어요')).toBeTruthy();

    const editButtons = screen.getAllByRole('button', { name: '스코어카드 수정' });
    await fireEvent.press(editButtons[0]!);
    expect(screen.queryByText('경기를 불러오지 못했어요')).toBeNull();
    expect(screen.getByLabelText('수정 사유')).toBeTruthy();
  });

  it('경기 본체 로드 실패 시에만 전체 에러 배너를 보인다', async () => {
    mockGetMatch.mockRejectedValue(new Error('gone'));
    await renderScreen();
    expect(await screen.findByText('경기를 불러오지 못했어요')).toBeTruthy();
  });
});

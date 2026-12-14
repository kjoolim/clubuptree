import { render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { setLocale } from '../../../lib/i18n';
import { ThemeProvider } from '../../../ui/theme';
import { useClubStore } from '../../club/clubStore';
import { HoleByHoleScreen } from '../screens/HoleByHoleScreen';

const MATCH = 'm1111111-1111-4111-8111-111111111111';
const CLUB = 'c1111111-1111-4111-8111-111111111111';

const mockGetMatch = jest.fn();
const mockGolfRound = jest.fn();
const mockCoursePars = jest.fn();

jest.mock('expo-router', () => ({
  router: { replace: jest.fn(), canGoBack: () => true, back: jest.fn() },
  useLocalSearchParams: () => ({ id: MATCH }),
}));

jest.mock('../api', () => ({
  getMatch: (...a: unknown[]) => mockGetMatch(...a),
  getGolfRound: (...a: unknown[]) => mockGolfRound(...a),
  getCourseHolePars: (...a: unknown[]) => mockCoursePars(...a),
}));

describe('CLU-179 홀별 입력 진입', () => {
  beforeAll(async () => {
    await setLocale('ko');
  });

  beforeEach(() => {
    useClubStore.setState({
      activeClubId: CLUB,
      clubs: [{ id: CLUB, name: '굿샷', sport: 'golf', role: 'member', level: 1 }],
    });
    mockGetMatch.mockReset();
    mockGolfRound.mockReset();
    mockCoursePars.mockReset().mockResolvedValue({
      front: null,
      back: null,
      frontName: null,
      backName: null,
    });
  });

  it('파가 없으면 운영진 요청 안내를 보인다', async () => {
    mockGetMatch.mockResolvedValue({
      id: MATCH,
      club_id: CLUB,
      sport: 'golf',
      status: 'confirmed',
      played_at: '2026-12-19T22:30:00.000Z',
      entered_by: 'a0000000-0000-4000-8000-000000000001',
      auto_confirm_at: null,
      confirmed_at: null,
    });
    mockGolfRound.mockResolvedValue({
      round_kind: 'field',
      course_name: '이름만 코스',
      holes: 9,
      par: 36,
      hole_pars: null,
    });

    await render(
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

    expect(await screen.findByRole('header', { name: '홀별 입력' })).toBeTruthy();
    expect(screen.getByText('홀별 파가 없어요. 운영진에게 요청해 주세요')).toBeTruthy();
    expect(screen.getByRole('button', { name: '경기 상세로' })).toBeTruthy();
  });
});

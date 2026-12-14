import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { setLocale } from '../../../lib/i18n';
import { ThemeProvider } from '../../../ui/theme';
import { useClubStore } from '../../club/clubStore';
import { MemberStatsScreen } from '../screens/MemberStatsScreen';

const CLUB = 'c1111111-1111-4111-8111-111111111111';
const ME = 'u1111111-1111-4111-8111-111111111111';
const MATCH = 'm1111111-1111-4111-8111-111111111111';
const mockPush = jest.fn();
const mockStats = jest.fn();

jest.mock('expo-router', () => ({
  router: { push: (...a: unknown[]) => mockPush(...a), canGoBack: () => true, back: jest.fn() },
  useLocalSearchParams: () => ({ id: ME }),
}));

jest.mock('../api', () => ({
  getMemberStats: (...a: unknown[]) => mockStats(...a),
}));

describe('SCR-302 개인 기록 최근 라운드 이동 (CLU-173)', () => {
  beforeAll(async () => {
    await setLocale('ko');
  });

  beforeEach(() => {
    mockPush.mockReset();
    useClubStore.setState({
      activeClubId: CLUB,
      clubs: [{ id: CLUB, name: '굿샷', sport: 'golf', role: 'member', level: 1 }],
    });
    mockStats.mockReset().mockResolvedValue({
      rating_series: [],
      recent: [],
      stats: {
        games: 1,
        wins: 0,
        losses: 0,
        win_rate: 0,
        avg_gross: 88,
        best_gross: 88,
        recent_rounds: [
          {
            match_id: MATCH,
            played_at: '2026-12-10T02:00:00.000Z',
            gross: 88,
            round_kind: 'field',
          },
        ],
      },
      head_to_head: [],
    });
  });

  it('최근 라운드 줄을 누르면 경기 상세로 간다', async () => {
    await render(
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 390, height: 844 },
          insets: { top: 0, left: 0, right: 0, bottom: 0 },
        }}
      >
        <ThemeProvider>
          <MemberStatsScreen />
        </ThemeProvider>
      </SafeAreaProvider>,
    );
    await fireEvent.press(
      await screen.findByRole('button', { name: /2026-12-10 · 필드 · 88타 상세 보기/ }),
    );
    expect(mockPush).toHaveBeenCalledWith(`/match/${MATCH}`);
  });
});

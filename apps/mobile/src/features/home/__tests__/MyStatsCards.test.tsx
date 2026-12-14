import { fireEvent, render, screen } from '@testing-library/react-native';

import { setLocale } from '../../../lib/i18n';
import { ThemeProvider } from '../../../ui/theme';
import { MyStatsCards } from '../components/MyStatsCards';

const CLUB = 'c1111111-1111-4111-8111-111111111111';
const ME = 'u1111111-1111-4111-8111-111111111111';
const MATCH = 'm1111111-1111-4111-8111-111111111111';
const mockPush = jest.fn();
const mockBoard = jest.fn();
const mockStats = jest.fn();

jest.mock('expo-router', () => ({
  router: { push: (...a: unknown[]) => mockPush(...a) },
}));

jest.mock('../../../lib/auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: ME } }),
}));

jest.mock('../../rank/api', () => ({
  getLeaderboard: (...a: unknown[]) => mockBoard(...a),
  getMemberStats: (...a: unknown[]) => mockStats(...a),
}));

describe('SCR-101 내 기록 카드 이동 (CLU-173)', () => {
  beforeAll(async () => {
    await setLocale('ko');
  });

  beforeEach(() => {
    mockPush.mockReset();
    mockBoard.mockReset().mockResolvedValue([
      {
        rank: 1,
        user: { id: ME, nickname: '나' },
        value: 14.2,
        games: 3,
        provisional: false,
        delta_30d: -0.6,
      },
    ]);
    mockStats.mockReset().mockResolvedValue({
      rating_series: [],
      recent: [],
      stats: {
        games: 3,
        wins: 0,
        losses: 0,
        win_rate: 0,
        best_gross: 81,
        recent_rounds: [
          {
            match_id: MATCH,
            played_at: '2026-11-10T02:00:00.000Z',
            gross: 81,
            round_kind: 'field',
          },
        ],
      },
      head_to_head: [],
    });
  });

  it('핸디 칸은 개인 기록으로, 베스트 칸은 최근 경기 상세로 간다', async () => {
    await render(
      <ThemeProvider>
        <MyStatsCards clubId={CLUB} sport="golf" />
      </ThemeProvider>,
    );
    await fireEvent.press(await screen.findByRole('button', { name: '내 기록 상세 보기' }));
    expect(mockPush).toHaveBeenCalledWith(`/rank/member/${ME}`);
    await fireEvent.press(screen.getByRole('button', { name: '최근 경기 상세 보기' }));
    expect(mockPush).toHaveBeenCalledWith(`/match/${MATCH}`);
  });
});

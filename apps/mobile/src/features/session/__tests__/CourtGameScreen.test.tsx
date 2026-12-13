import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { setLocale } from '../../../lib/i18n';
import { ThemeProvider } from '../../../ui/theme';
import { useClubStore } from '../../club/clubStore';
import { CourtGameScreen } from '../screens/CourtGameScreen';

const ME = 'a0000000-0000-4000-8000-000000000001';
const GAME = 'b0000000-0000-4000-8000-000000000001';
const SESSION = 'c0000000-0000-4000-8000-000000000001';
const CLUB = 'd0000000-0000-4000-8000-000000000001';

const mockLoadGame = jest.fn();
const mockUpdateScore = jest.fn();
const mockCourtFinish = jest.fn();
const mockCourtStart = jest.fn();
const mockEnqueue = jest.fn();
const mockRemove = jest.fn();
const mockList = jest.fn();
const mockSubscribe = jest.fn();

jest.mock('expo-router', () => ({
  router: { replace: jest.fn(), canGoBack: () => false, back: jest.fn(), push: jest.fn() },
  useLocalSearchParams: () => ({ id: SESSION, gameId: GAME }),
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
    outbox: {
      list: (...a: unknown[]) => mockList(...a),
      remove: (...a: unknown[]) => mockRemove(...a),
    },
  }),
}));

jest.mock('../api', () => ({
  loadGame: (...a: unknown[]) => mockLoadGame(...a),
  updateScore: (...a: unknown[]) => mockUpdateScore(...a),
  courtFinish: (...a: unknown[]) => mockCourtFinish(...a),
  courtStart: (...a: unknown[]) => mockCourtStart(...a),
  confirmFormatChange: jest.fn(),
  editLockedGame: jest.fn(),
  subscribeBoardChannel: (...a: unknown[]) => mockSubscribe(...a),
}));

const format = {
  id: 'f1',
  label: '25점 1게임',
  points: 25,
  games_to_win: 1,
  deuce_cap: 30,
};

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

function playingSnap() {
  return {
    session: {
      id: SESSION,
      club_id: CLUB,
      event_id: null,
      status: 'open',
      courts: [{ no: 2, label: '2번', blocked: false }],
      default_format: format,
      rules: {
        queue_modes: ['solo'],
        max_grade_gap: 2,
        max_consecutive: 3,
        call_timeout_min: 3,
        game_overtime_min: 25,
        auto_close_hours: 2,
        require_score: false,
      },
      display_token: null,
      kiosk_enabled: false,
      state_version: 1,
      opened_at: '2026-12-13T09:00:00.000Z',
      closed_at: null,
      locked_at: null,
    },
    game: {
      id: GAME,
      session_id: SESSION,
      seq: 1,
      status: 'playing',
      court_no: 2,
      team1: ['e0000000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000003'],
      team2: [ME, 'e0000000-0000-4000-8000-000000000004'],
      format,
      scores: [{ t1: 16, t2: 19 }],
      winner: null,
      source: 'auto',
      called_at: '2026-12-13T09:10:00.000Z',
      started_at: '2026-12-13T09:11:00.000Z',
      finished_at: null,
      pending_format: null,
      pending_format_by: null,
      updated_by: ME,
      updated_at: '2026-12-13T09:12:00.000Z',
    },
    myPlayerState: 'in' as const,
    edits: [
      {
        id: 1,
        game_id: GAME,
        edited_by: 'e0000000-0000-4000-8000-000000000004',
        before: { scores: [{ t1: 16, t2: 18 }] },
        after: { scores: [{ t1: 16, t2: 19 }] },
        reason: null,
        created_at: '2026-12-13T09:12:00.000Z',
      },
    ],
    grades: {
      [ME]: 'C',
      'e0000000-0000-4000-8000-000000000002': 'B',
      'e0000000-0000-4000-8000-000000000003': 'C',
      'e0000000-0000-4000-8000-000000000004': 'B',
    },
    names: {
      [ME]: '나',
      'e0000000-0000-4000-8000-000000000002': '정민수',
      'e0000000-0000-4000-8000-000000000003': '윤서아',
      'e0000000-0000-4000-8000-000000000004': '조현우',
    },
    formats: [format],
  };
}

describe('CourtGameScreen SCR-611', () => {
  beforeAll(async () => {
    await setLocale('ko');
  });

  beforeEach(() => {
    useClubStore.setState({
      hydrated: true,
      activeClubId: CLUB,
      clubs: [{ id: CLUB, name: '배드민턴', sport: 'badminton', role: 'member', level: 1 }],
    });
    jest.clearAllMocks();
    mockList.mockResolvedValue([]);
    mockEnqueue.mockImplementation(async (input: { id: string }) => ({
      id: input.id,
      idempotencyKey: input.id,
      type: 'x',
      payload: {},
      status: 'pending',
      attempts: 0,
      createdAt: 1,
    }));
    mockRemove.mockResolvedValue(undefined);
    mockSubscribe.mockReturnValue({ notifyReload: jest.fn(), close: jest.fn() });
    mockLoadGame.mockResolvedValue(playingSnap());
    mockUpdateScore.mockResolvedValue(undefined);
  });

  it('목업 영역: 방식·점수·안내·게임 끝 버튼이 보인다', async () => {
    render(wrap(<CourtGameScreen />));
    await waitFor(() => expect(screen.getByText(/25점 1게임/)).toBeTruthy());
    expect(screen.getByLabelText('1팀 점수 더하기')).toBeTruthy();
    expect(screen.getByLabelText('2팀 점수 더하기')).toBeTruthy();
    expect(screen.getByText(/점수는 4명 화면/)).toBeTruthy();
    expect(screen.getByText('게임 끝 (코트 아웃)')).toBeTruthy();
    expect(screen.getByText(/최근 변경/)).toBeTruthy();
  });

  it('점수 + 누르면 update_score 아웃박스·API를 탄다', async () => {
    render(wrap(<CourtGameScreen />));
    await waitFor(() => expect(screen.getByLabelText('2팀 점수 더하기')).toBeTruthy());
    await act(async () => {
      fireEvent.press(screen.getByLabelText('2팀 점수 더하기'));
    });
    await waitFor(() => expect(mockEnqueue).toHaveBeenCalled(), { timeout: 2000 });
    await waitFor(() => expect(mockUpdateScore).toHaveBeenCalled());
    const scores = mockUpdateScore.mock.calls[0]?.[1] as { t1: number; t2: number }[];
    expect(scores?.[0]).toEqual({ t1: 16, t2: 20 });
  });

  function snapScored(scores: { t1: number; t2: number }[], updatedAt: string) {
    const base = playingSnap();
    return {
      ...base,
      game: { ...base.game, scores, updated_at: updatedAt, status: 'playing' as const },
    };
  }

  function delay(ms: number) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  it('재조회와 거절된 이전 저장이 그 사이 올린 점수를 지우지 않는다', async () => {
    let serverScores: { t1: number; t2: number }[] = [];
    let serverUpdated = '2026-12-13T09:12:00.000Z';
    let loadsAtNew = 0;
    mockLoadGame.mockImplementation(async () => {
      if (serverUpdated === '2026-12-13T09:13:00.000Z') loadsAtNew += 1;
      return snapScored(
        serverScores.map((s) => ({ ...s })),
        serverUpdated,
      );
    });
    let onChange: () => void = () => {};
    mockSubscribe.mockImplementation((_id: string, cb: () => void) => {
      onChange = cb;
      return { close: jest.fn() };
    });
    let rejectFirst: (err: Error) => void = () => {};
    let calls = 0;
    mockUpdateScore.mockImplementation(() => {
      calls += 1;
      if (calls === 1) {
        return new Promise<void>((_resolve, reject) => {
          rejectFirst = reject;
        });
      }
      serverScores = [{ t1: 2, t2: 0 }];
      serverUpdated = '2026-12-13T09:13:00.000Z';
      return Promise.resolve();
    });

    await render(wrap(<CourtGameScreen />));
    await screen.findByLabelText('1팀 점수 더하기');
    await act(async () => {
      fireEvent.press(screen.getByLabelText('1팀 점수 더하기'));
    });
    await screen.findByLabelText('1팀 1점');
    await act(async () => {
      await delay(400);
    });
    expect(calls).toBe(1);

    await act(async () => {
      fireEvent.press(screen.getByLabelText('1팀 점수 더하기'));
    });
    expect(screen.getByLabelText('1팀 2점')).toBeTruthy();

    serverScores = [];
    serverUpdated = '2026-12-13T09:12:00.000Z';
    await act(async () => {
      onChange();
      await delay(30);
    });
    expect(screen.getByLabelText('1팀 2점')).toBeTruthy();

    const rejected = Object.assign(new Error('INVALID_STATE'), { name: 'INVALID_STATE' });
    await act(async () => {
      rejectFirst(rejected);
      await delay(30);
    });
    expect(screen.getByLabelText('1팀 2점')).toBeTruthy();
    expect(screen.queryByText('요청을 처리하지 못했어요')).toBeNull();

    await waitFor(() => expect(calls).toBe(2));
    await waitFor(() => expect(loadsAtNew).toBeGreaterThan(0));
    serverScores = [{ t1: 1, t2: 0 }];
    serverUpdated = '2026-12-13T09:12:30.000Z';
    await act(async () => {
      onChange();
      await delay(30);
    });
    expect(screen.getByLabelText('1팀 2점')).toBeTruthy();
  });

  it('이미 반영한 점수보다 이전 재조회는 점수판을 내리지 않는다', async () => {
    let serverScores: { t1: number; t2: number }[] = [];
    let serverUpdated = '2026-12-13T09:12:00.000Z';
    let loadsAtNew = 0;
    mockLoadGame.mockImplementation(async () => {
      if (serverUpdated === '2026-12-13T09:13:00.000Z') loadsAtNew += 1;
      return snapScored(
        serverScores.map((s) => ({ ...s })),
        serverUpdated,
      );
    });
    let onChange: () => void = () => {};
    mockSubscribe.mockImplementation((_id: string, cb: () => void) => {
      onChange = cb;
      return { close: jest.fn() };
    });
    mockUpdateScore.mockImplementation(
      async (_id: unknown, scores: { t1: number; t2: number }[]) => {
        serverScores = scores.map((s) => ({ ...s }));
        serverUpdated = '2026-12-13T09:13:00.000Z';
      },
    );

    await render(wrap(<CourtGameScreen />));
    await screen.findByLabelText('1팀 점수 더하기');
    await act(async () => {
      fireEvent.press(screen.getByLabelText('1팀 점수 더하기'));
      fireEvent.press(screen.getByLabelText('1팀 점수 더하기'));
    });
    expect(screen.getByLabelText('1팀 2점')).toBeTruthy();
    await waitFor(() => expect(mockUpdateScore).toHaveBeenCalled());
    await waitFor(() => expect(loadsAtNew).toBeGreaterThan(0));
    await screen.findByLabelText('1팀 2점');

    serverScores = [{ t1: 1, t2: 0 }];
    serverUpdated = '2026-12-13T09:12:30.000Z';
    await act(async () => {
      onChange();
      await delay(30);
    });
    expect(screen.getByLabelText('1팀 2점')).toBeTruthy();
  });
});

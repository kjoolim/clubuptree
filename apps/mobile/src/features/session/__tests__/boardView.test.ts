import {
  buildCourtTiles,
  buildWaitingRows,
  defaultCourts,
  findMyNextGame,
  fullPlayerName,
  myStatus,
  shortName,
  teamFullLabels,
  teamPairLabel,
} from '../boardView';
import type { BoardSnapshot } from '../api';

const ME = 'a0000000-0000-4000-8000-000000000001';
const U2 = 'a0000000-0000-4000-8000-000000000002';
const U3 = 'a0000000-0000-4000-8000-000000000003';
const U4 = 'a0000000-0000-4000-8000-000000000004';

function board(partial: Partial<BoardSnapshot> = {}): BoardSnapshot {
  return {
    session: {
      id: 's0000000-0000-4000-8000-000000000001',
      club_id: 'c0000000-0000-4000-8000-000000000001',
      event_id: null,
      status: 'open',
      courts: [
        { no: 1, label: '1번', blocked: false },
        { no: 2, label: '2번', blocked: false },
      ],
      default_format: { id: 'f1', label: '25점 1게임', points: 25, games_to_win: 1 },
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
      state_version: 1,
      opened_at: '2026-12-13T00:00:00.000Z',
      closed_at: null,
      locked_at: null,
    },
    players: [
      {
        session_id: 's0000000-0000-4000-8000-000000000001',
        user_id: ME,
        state: 'in',
        games_played: 3,
        consecutive_games: 1,
        checked_in_at: '2026-12-13T00:00:00.000Z',
      },
    ],
    queue: [],
    games: [],
    finished: [],
    eventTitle: '목요 정기 운동',
    grades: { [ME]: 'C', [U2]: 'C', [U3]: 'B', [U4]: 'C' },
    names: { [ME]: '김나', [U2]: '이민정', [U3]: '박준호', [U4]: '최유리' },
    ...partial,
  };
}

describe('boardView', () => {
  it('shortName은 나를 meLabel로 쓴다', () => {
    expect(shortName('김나', ME, ME, '나')).toBe('나');
    expect(shortName('이민정', ME, U2, '나')).toBe('이');
  });

  it('팀 라벨에 급수를 붙인다', () => {
    expect(teamPairLabel([ME, U2], board().names, board().grades, ME, '나')).toBe('나C·이C');
  });

  it('코트 타일과 내 다음 게임을 만든다', () => {
    const g = {
      id: 'g0000000-0000-4000-8000-000000000001',
      session_id: 's0000000-0000-4000-8000-000000000001',
      seq: 1,
      status: 'queued' as const,
      court_no: null,
      team1: [ME, U2],
      team2: [U3, U4],
      format: board().session.default_format,
      scores: [],
      source: 'auto' as const,
      called_at: null,
      started_at: null,
      finished_at: null,
    };
    const b = board({ games: [g] });
    expect(findMyNextGame(b, ME)?.waitRank).toBe(1);
    expect(myStatus(b, ME)).toEqual({
      state: 'in',
      gamesPlayed: 3,
      wins: 0,
      waitRank: 1,
      etaMin: 4,
    });
    expect(buildWaitingRows(b, ME)[0]?.mine).toBe(true);
  });

  it('끝난 게임 승수와 전체 이름을 만든다', () => {
    const finished = {
      id: 'g0000000-0000-4000-8000-000000000099',
      session_id: 's0000000-0000-4000-8000-000000000001',
      seq: 0,
      status: 'finished' as const,
      court_no: 1,
      team1: [ME, U2],
      team2: [U3, U4],
      format: board().session.default_format,
      scores: [{ t1: 21, t2: 19 }],
      winner: 1 as const,
      source: 'auto' as const,
      called_at: null,
      started_at: null,
      finished_at: '2026-12-13T01:00:00.000Z',
    };
    const b = board({ finished: [finished] });
    expect(myStatus(b, ME).wins).toBe(1);
    expect(fullPlayerName(U2, b.names, ME, '나')).toBe('이민정');
    expect(teamFullLabels([ME, U2], b.names, b.grades, ME, '나')).toEqual([
      { name: '나', grade: 'C' },
      { name: '이민정', grade: 'C' },
    ]);
  });

  it('playing 코트는 점수를 보여 준다', () => {
    const g = {
      id: 'g0000000-0000-4000-8000-000000000002',
      session_id: 's0000000-0000-4000-8000-000000000001',
      seq: 1,
      status: 'playing' as const,
      court_no: 1,
      team1: [U2, U3],
      team2: [U4, ME],
      format: board().session.default_format,
      scores: [{ t1: 18, t2: 15 }],
      source: 'four' as const,
      called_at: null,
      started_at: new Date(Date.now() - 12 * 60000).toISOString(),
      finished_at: null,
    };
    const tiles = buildCourtTiles(board({ games: [g] }), Date.now());
    expect(tiles[0]?.scoreLabel).toBe('18 : 15');
    expect(tiles[0]?.elapsedMin).toBeGreaterThanOrEqual(11);
  });

  it('defaultCourts는 1~20면·라벨은 주입', () => {
    const label = (no: number) => `${no}번`;
    expect(defaultCourts(4, label)).toHaveLength(4);
    expect(defaultCourts(0, label)[0]?.label).toBe('1번');
    expect(defaultCourts(99, label)).toHaveLength(20);
  });
});

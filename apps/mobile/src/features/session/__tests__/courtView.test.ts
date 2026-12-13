import {
  canEditScores,
  currentSetScores,
  formatDisplay,
  formatElapsed,
  latestScoreEdit,
  isOlderGameUpdatedAt,
  scorePointsTotal,
  withBumpedScore,
} from '../courtView';
import type { SessionFormat, SessionGameEdit } from '../api';

const fmt: SessionFormat = {
  id: 'f1',
  label: '25점 1게임',
  points: 25,
  games_to_win: 1,
  deuce_cap: 30,
};

describe('courtView', () => {
  it('formatDisplay는 듀스 cap을 라벨에 붙인다(중복 없으면)', () => {
    expect(formatDisplay(fmt)).toBe('25점 1게임');
    expect(formatDisplay(fmt, (n) => `듀스 ${n}`)).toBe('25점 1게임 · 듀스 30');
    expect(formatDisplay({ ...fmt, label: '25점 1게임 · 듀스 30' }, (n) => `듀스 ${n}`)).toBe(
      '25점 1게임 · 듀스 30',
    );
  });

  it('경과 시간을 m:ss로 만든다', () => {
    const started = new Date('2026-12-13T10:00:00.000Z').toISOString();
    const now = Date.parse('2026-12-13T10:07:42.000Z');
    expect(formatElapsed(started, now)).toBe('7:42');
  });

  it('점수 ±1을 현재 세트에 반영한다', () => {
    expect(withBumpedScore([], 1, 1)).toEqual([{ t1: 1, t2: 0 }]);
    expect(withBumpedScore([{ t1: 16, t2: 19 }], 2, 1)).toEqual([{ t1: 16, t2: 20 }]);
    expect(withBumpedScore([{ t1: 0, t2: 0 }], 1, -1)).toEqual([{ t1: 0, t2: 0 }]);
    expect(currentSetScores([])).toEqual({ t1: 0, t2: 0 });
    expect(scorePointsTotal([{ t1: 2, t2: 1 }])).toBe(3);
  });

  it('더 이전 updated_at 재조회는 낡은 점수로 본다', () => {
    expect(isOlderGameUpdatedAt('2026-12-13T09:12:00.000Z', '2026-12-13T09:12:01.000Z')).toBe(true);
    expect(isOlderGameUpdatedAt('2026-12-13T09:12:01.000Z', '2026-12-13T09:12:00.000Z')).toBe(
      false,
    );
    expect(isOlderGameUpdatedAt('2026-12-13T09:12:00.000Z', '2026-12-13T09:12:00.000Z')).toBe(
      false,
    );
    expect(isOlderGameUpdatedAt(null, '2026-12-13T09:12:00.000Z')).toBe(false);
  });

  it('최근 점수 변경 이력을 고른다', () => {
    const edits: SessionGameEdit[] = [
      {
        id: 2,
        game_id: 'g0000000-0000-4000-8000-000000000001',
        edited_by: 'u0000000-0000-4000-8000-000000000002',
        before: { scores: [{ t1: 18, t2: 16 }] },
        after: { scores: [{ t1: 18, t2: 16 }], status: 'finished' },
        reason: null,
        created_at: '2026-12-13T10:01:00.000Z',
      },
      {
        id: 1,
        game_id: 'g0000000-0000-4000-8000-000000000001',
        edited_by: 'u0000000-0000-4000-8000-000000000002',
        before: { scores: [{ t1: 18, t2: 16 }] },
        after: { scores: [{ t1: 19, t2: 16 }] },
        reason: null,
        created_at: '2026-12-13T10:00:50.000Z',
      },
    ];
    const latest = latestScoreEdit(edits);
    expect(latest?.to).toEqual({ t1: 19, t2: 16 });
    expect(latest?.from).toEqual({ t1: 18, t2: 16 });
  });

  it('잠금 후에는 운영진만 수정할 수 있다', () => {
    const base = {
      sessionStatus: 'closed' as const,
      lockedAt: '2026-12-13T12:00:00.000Z',
      gameStatus: 'finished' as const,
      meId: 'me',
      team1: ['me', 'a'],
      team2: ['b', 'c'],
      myPlayerState: 'out' as const,
    };
    expect(canEditScores({ ...base, isAdmin: false }).ok).toBe(false);
    expect(canEditScores({ ...base, isAdmin: true })).toEqual({
      ok: true,
      lockedAdminOnly: true,
    });
  });
});

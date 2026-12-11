import { describe, expect, it } from 'vitest';

import { balanceTeams } from './balance';
import { DEFAULT_TEAM_RATING, resolveTeamRatings } from './teamRatings';

describe('resolveTeamRatings (편짜기 실력 점수)', () => {
  it('배치 중·기록 없음은 기록 있는 참가자 평균으로 채운다', () => {
    const r = resolveTeamRatings([
      { id: 'a', value: 1600, provisional: false },
      { id: 'b', value: 1400, provisional: true },
      { id: 'c', value: null, provisional: true },
    ]);
    expect(r.clubAverage).toBe(1500);
    expect(r.effective).toEqual({ a: 1600, b: 1500, c: 1500 });
    expect(r.shown).toEqual({ a: 1600, b: null, c: null });
    expect(r.players).toEqual([
      { id: 'a', rating: 1600, provisional: false },
      { id: 'b', rating: 1400, provisional: true },
      { id: 'c', rating: 1500, provisional: true },
    ]);
  });

  it('아무도 기록이 없으면 기본값', () => {
    const r = resolveTeamRatings([
      { id: 'a', value: null, provisional: true },
      { id: 'b', value: null, provisional: false },
    ]);
    expect(r.clubAverage).toBe(DEFAULT_TEAM_RATING);
    expect(r.effective).toEqual({ a: DEFAULT_TEAM_RATING, b: DEFAULT_TEAM_RATING });
    expect(r.shown).toEqual({ a: null, b: null });
  });

  it('balanceTeams 팀 평균과 effective 평균이 같다', () => {
    const r = resolveTeamRatings([
      { id: 'a', value: 1700, provisional: false },
      { id: 'b', value: 1300, provisional: false },
      { id: 'c', value: 1550, provisional: false },
      { id: 'd', value: 1200, provisional: true },
    ]);
    const result = balanceTeams({ players: r.players, teamCount: 2, seed: 1, clubAverage: r.clubAverage });
    for (const team of result.teams) {
      const avg = team.playerIds.reduce((s, id) => s + r.effective[id]!, 0) / team.playerIds.length;
      expect(team.average).toBeCloseTo(avg);
    }
  });
});

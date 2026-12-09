import { describe, expect, it } from 'vitest';

import { rankTournamentStandings } from './standings.js';

describe('rankTournamentStandings', () => {
  const rows = [
    { userId: 'a', gross: 90, handicap: 10 },
    { userId: 'b', gross: 85, handicap: 5 },
    { userId: 'c', gross: 85, handicap: 8 },
  ];

  it('ranks gross ascending with ties', () => {
    const r = rankTournamentStandings(rows, 'gross');
    expect(r.map((x) => [x.userId, x.rank])).toEqual([
      ['b', 1],
      ['c', 1],
      ['a', 3],
    ]);
  });

  it('ranks net after handicap', () => {
    const r = rankTournamentStandings(rows, 'net');
    expect(r[0]?.userId).toBe('c');
    expect(r[0]?.net).toBe(77);
  });
});
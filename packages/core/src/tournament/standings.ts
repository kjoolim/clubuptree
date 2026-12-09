/** 월례회·대회 순위 (그로스/네트). 순수 함수. */

export type StandingRowInput = {
  userId: string;
  gross: number;
  /** 적용 핸디 (스냅샷 전에는 클럽 핸디 임시값) */
  handicap: number;
};

export type StandingRow = StandingRowInput & {
  rank: number;
  net: number;
};

function netScore(gross: number, handicap: number): number {
  const h = Math.round(handicap);
  return gross - h;
}

function compareGross(a: StandingRowInput, b: StandingRowInput): number {
  if (a.gross !== b.gross) return a.gross - b.gross;
  return a.userId.localeCompare(b.userId);
}

function compareNet(a: StandingRowInput, b: StandingRowInput): number {
  const na = netScore(a.gross, a.handicap);
  const nb = netScore(b.gross, b.handicap);
  if (na !== nb) return na - nb;
  if (a.gross !== b.gross) return a.gross - b.gross;
  return a.userId.localeCompare(b.userId);
}

/** 동점은 같은 순위, 다음 순위는 건너뜀 (1,2,2,4). */
export function rankTournamentStandings(
  rows: StandingRowInput[],
  mode: 'gross' | 'net',
): StandingRow[] {
  const cmp = mode === 'gross' ? compareGross : compareNet;
  const sorted = [...rows].sort(cmp);
  const out: StandingRow[] = [];
  let rank = 0;
  let prevKey: string | null = null;
  for (let i = 0; i < sorted.length; i += 1) {
    const row = sorted[i]!;
    const net = netScore(row.gross, row.handicap);
    const key =
      mode === 'gross'
        ? `g:${row.gross}`
        : `n:${net}:g:${row.gross}`;
    if (key !== prevKey) {
      rank = i + 1;
      prevKey = key;
    }
    out.push({ ...row, rank, net });
  }
  return out;
}
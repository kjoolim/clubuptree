/** 족구 Elo (docs/04_DATA_MODEL §5.2). 순수 함수 — 외부 의존 없음. */

export type EloSide = 'us' | 'them';

export function expectedScore(ratingUs: number, ratingThem: number): number {
  return 1 / (1 + 10 ** ((ratingThem - ratingUs) / 400));
}

/** games < 10 → K=40, 그 외 24 */
export function eloK(gamesPlayed: number): number {
  return gamesPlayed < 10 ? 40 : 24;
}

/**
 * 세트 마진 가중치 (옵션).
 * margin_weight = 0.5 + 0.5 × min(1, setPointDiffSum / (pointsPerSet × setsToWin))
 */
export function marginWeight(input: {
  setPointDiffSum: number;
  pointsPerSet: number;
  setsToWin: number;
}): number {
  const denom = input.pointsPerSet * input.setsToWin;
  if (denom <= 0) return 1;
  const ratio = Math.min(1, Math.abs(input.setPointDiffSum) / denom);
  return 0.5 + 0.5 * ratio;
}

export function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/**
 * 한 선수의 Δ. 팀 평균으로 E를 구하고, 선수 본인 K·가중치를 적용.
 * S = 1(승) / 0(패)
 */
export function eloDelta(input: {
  teamAvgUs: number;
  teamAvgThem: number;
  won: boolean;
  gamesPlayed: number;
  marginWeight?: number;
}): number {
  const e = expectedScore(input.teamAvgUs, input.teamAvgThem);
  const s = input.won ? 1 : 0;
  const k = eloK(input.gamesPlayed);
  const w = input.marginWeight ?? 1;
  return round1(k * (s - e) * w);
}

export function teamAverage(ratings: number[]): number {
  if (ratings.length === 0) {
    throw new Error('팀 레이팅이 비어 있어요');
  }
  return ratings.reduce((a, b) => a + b, 0) / ratings.length;
}

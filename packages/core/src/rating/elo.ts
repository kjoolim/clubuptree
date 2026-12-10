/** 족구 Elo (docs/04_DATA_MODEL §5.2). 순수 함수 — 외부 의존 없음. */

export type EloSide = 'us' | 'them';

export type SetScore = { us: number; them: number };

export function expectedScore(ratingUs: number, ratingThem: number): number {
  return 1 / (1 + 10 ** ((ratingThem - ratingUs) / 400));
}

/** games < 10 → K=40, 그 외 24 */
export function eloK(gamesPlayed: number): number {
  return gamesPlayed < 10 ? 40 : 24;
}

/**
 * 세트 마진 가중치 (옵션).
 * 세트득실차합 = |Σ(우리득점 − 상대득점)| (부호 합의 절대값)
 * margin_weight = 0.5 + 0.5 × min(1, 세트득실차합 / (pointsPerSet × setsToWin))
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

/** 세트 점수 배열에서 부호 합(우리 − 상대)을 구해 가중치 계산 */
export function marginWeightFromSets(
  sets: SetScore[],
  pointsPerSet: number,
  setsToWin: number,
): number {
  const setPointDiffSum = sets.reduce((sum, s) => sum + (s.us - s.them), 0);
  return marginWeight({ setPointDiffSum, pointsPerSet, setsToWin });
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

/** 기록이 없는 회원의 시작 실력 점수 (서버 평균 계산의 coalesce 값과 같다) */
export const ELO_INITIAL_RATING = 1500;

export function teamAverage(ratings: number[]): number {
  if (ratings.length === 0) {
    throw new Error('팀 레이팅이 비어 있어요');
  }
  return ratings.reduce((a, b) => a + b, 0) / ratings.length;
}

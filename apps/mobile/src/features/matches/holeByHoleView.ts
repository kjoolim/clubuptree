import { defaultHoleStroke, validateHoleScores } from '@clubuptree/core';

import { STROKE_MAX, STROKE_MIN } from './components/ScorecardInputGrid';

/** CLU-180 홀별 입력 표시·검증 헬퍼 (FR-B10) */

export type HoleHalf = 'OUT' | 'IN';

export function halfForIndex(index: number): HoleHalf {
  return index < 9 ? 'OUT' : 'IN';
}

export function indexesForHalf(holes: 9 | 18, half: HoleHalf): number[] {
  if (half === 'OUT') return Array.from({ length: Math.min(9, holes) }, (_, i) => i);
  if (holes <= 9) return [];
  return Array.from({ length: holes - 9 }, (_, i) => i + 9);
}

export function initHoleScores(
  holes: 9 | 18,
  existing: readonly number[] | null | undefined,
  holePars: readonly number[] | null | undefined,
): number[] {
  if (existing != null && existing.length === holes) return [...existing];
  return Array.from({ length: holes }, (_, i) => defaultHoleStroke(holePars?.[i] ?? null));
}

export function clampHoleStroke(n: number): number {
  if (!Number.isFinite(n)) return STROKE_MIN;
  return Math.min(STROKE_MAX, Math.max(STROKE_MIN, Math.round(n)));
}

export function bumpHoleStroke(current: number, delta: number): number {
  return clampHoleStroke(current + delta);
}

export function sumHoleScores(scores: readonly number[]): number {
  return scores.reduce((a, b) => a + b, 0);
}

/** 합계만 있던 기록에 홀별을 채울 때: 홀 합 = 기존 gross 여야 저장 가능 */
export function canSaveHoleScores(
  holeScores: readonly number[],
  holes: 9 | 18,
  lockedGross: number | null,
): boolean {
  const gross = lockedGross ?? sumHoleScores(holeScores);
  return validateHoleScores(holeScores, holes, gross).ok;
}

export function formatVsPar(vs: number | null): string | null {
  if (vs == null) return null;
  if (vs === 0) return 'E';
  return vs > 0 ? `+${vs}` : String(vs);
}

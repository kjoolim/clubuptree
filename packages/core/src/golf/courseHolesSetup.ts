/**
 * 코스 홀 정보 편집 (CLU-203 / CourseSetup, FR-B10·B29).
 * DB golf_hole_pars_ok · golf_hole_handicaps_ok와 같은 규칙.
 */

import { validateHolePars } from './scorecard.js';

export const HOLE_PAR_OPTIONS = [3, 4, 5, 6] as const;
export type HoleParOption = (typeof HOLE_PAR_OPTIONS)[number];

/** get_course_holes.source → 화면 배지 키 */
export type CourseHoleSource = 'club_override' | 'master_verified' | 'master_unverified';

export function courseHoleSourceKey(source: string | null | undefined): CourseHoleSource {
  if (source === 'club_override') return 'club_override';
  if (source === 'master_verified') return 'master_verified';
  return 'master_unverified';
}

/** 홀 수만큼 기본 파4 */
export function defaultHolePars(holes: 9 | 18): number[] {
  return Array.from({ length: holes }, () => 4);
}

export function holeParsSum(pars: readonly number[]): number {
  return pars.reduce((a, b) => a + b, 0);
}

/** 핸디(스트로크 인덱스): null 허용. 있으면 길이=holes, 원소 1~18 */
export function validateHoleHandicaps(
  handicaps: readonly number[] | null | undefined,
  holes: 9 | 18,
): { ok: true } | { ok: false; reason: 'length' | 'value' } {
  if (handicaps == null) return { ok: true };
  if (handicaps.length !== holes) return { ok: false, reason: 'length' };
  if (!handicaps.every((h) => Number.isInteger(h) && h >= 1 && h <= 18)) {
    return { ok: false, reason: 'value' };
  }
  return { ok: true };
}

/** 저장 가능: 파 검증 OK + 핸디 null이거나 OK. par 합은 홀 파 합으로 맞춤 */
export function canSaveCourseHolesSetup(
  holePars: readonly number[],
  holes: 9 | 18,
  holeHandicaps: readonly number[] | null | undefined = null,
): boolean {
  const par = holeParsSum(holePars);
  const parsOk = validateHolePars(holePars, holes, par);
  if (!parsOk.ok) return false;
  return validateHoleHandicaps(holeHandicaps, holes).ok;
}

/** 빈 핸디 배열 → null (RPC default) */
export function normalizeHoleHandicaps(
  handicaps: readonly (number | null | undefined)[] | null | undefined,
  holes: 9 | 18,
): number[] | null {
  if (handicaps == null) return null;
  if (handicaps.length !== holes) return null;
  if (handicaps.every((h) => h == null)) return null;
  const out: number[] = [];
  for (const h of handicaps) {
    if (h == null || !Number.isInteger(h) || h < 1 || h > 18) return null;
    out.push(h);
  }
  return out;
}

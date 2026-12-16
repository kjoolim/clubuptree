/**
 * 코스 홀 정보 화면 순수 헬퍼 (CLU-203 / CourseSetup)
 */

import {
  canSaveCourseHolesSetup,
  courseHoleSourceKey,
  defaultHolePars,
  holeParsSum,
  normalizeHoleHandicaps,
  type CourseHoleSource,
} from "@clubuptree/core";

export type CourseSetupDraft = {
  holes: 9 | 18;
  holePars: number[];
  /** 홀별 핸디. null 칸 = 미입력 */
  holeHandicaps: (number | null)[];
  source: CourseHoleSource;
};

export function initCourseSetupDraft(input: {
  holes: number;
  holePars: number[] | null | undefined;
  holeHandicaps?: number[] | null | undefined;
  source?: string | null;
}): CourseSetupDraft {
  const holes = input.holes === 18 ? 18 : 9;
  const holePars =
    input.holePars != null && input.holePars.length === holes
      ? [...input.holePars]
      : defaultHolePars(holes);
  const holeHandicaps =
    input.holeHandicaps != null && input.holeHandicaps.length === holes
      ? input.holeHandicaps.map((h) => h)
      : Array.from({ length: holes }, () => null as number | null);
  return {
    holes,
    holePars,
    holeHandicaps,
    source: courseHoleSourceKey(input.source),
  };
}

export function setHolePar(draft: CourseSetupDraft, index: number, par: number): CourseSetupDraft {
  if (index < 0 || index >= draft.holes) return draft;
  if (![3, 4, 5, 6].includes(par)) return draft;
  const holePars = [...draft.holePars];
  holePars[index] = par;
  return { ...draft, holePars };
}

export function setHoleHandicap(
  draft: CourseSetupDraft,
  index: number,
  value: number | null,
): CourseSetupDraft {
  if (index < 0 || index >= draft.holes) return draft;
  if (value != null && (!Number.isInteger(value) || value < 1 || value > 18)) return draft;
  const holeHandicaps = [...draft.holeHandicaps];
  holeHandicaps[index] = value;
  return { ...draft, holeHandicaps };
}

export function courseSetupParTotal(draft: CourseSetupDraft): number {
  return holeParsSum(draft.holePars);
}

export function canSaveCourseSetup(draft: CourseSetupDraft): boolean {
  const handicaps = normalizeHoleHandicaps(draft.holeHandicaps, draft.holes);
  // 일부만 채운 핸디는 거부 (전부 비움 → null 허용)
  const anyHandicap = draft.holeHandicaps.some((h) => h != null);
  if (anyHandicap && handicaps == null) return false;
  return canSaveCourseHolesSetup(draft.holePars, draft.holes, handicaps);
}

export function courseSetupSavePayload(draft: CourseSetupDraft): {
  holePars: number[];
  holeHandicaps: number[] | null;
  par: number;
} {
  return {
    holePars: [...draft.holePars],
    holeHandicaps: normalizeHoleHandicaps(draft.holeHandicaps, draft.holes),
    par: holeParsSum(draft.holePars),
  };
}

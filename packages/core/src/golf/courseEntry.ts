/**
 * 코스 정보 등록 (FR-B29 ①, SCR-438b): 입력 검증과 홀 합계 비교.
 * 서버 add_golf_courses(0070)의 golf_course_valid와 같은 규칙. 홀 합계가 달라도 막지 않고 경고만 한다.
 */

export type CourseEntry = {
  name: string;
  holes: number;
  par: number;
};

export const COURSE_NAME_MAX = 20;
export const COURSE_ENTRY_MAX = 8;

/** 9홀 상한 45: 파6 홀이 있어도 golf_course_valid와 맞춤 (기존 40 → 45) */
const PAR_RANGE: Record<9 | 18, readonly [number, number]> = { 9: [27, 45], 18: [54, 80] };

/** 홀 수에 맞는 기본 파 (9홀 36, 18홀 72) */
export function defaultPar(holes: 9 | 18): number {
  return holes === 9 ? 36 : 72;
}

export type CourseEntryError = "name" | "duplicate" | "holes" | "par";

/** 한 줄 검증. 이름은 앞뒤 공백을 빼고 1–20자, 홀은 9·18, 파는 9홀 27–45·18홀 54–80 */
export function courseEntryError(
  entry: CourseEntry,
  others: readonly CourseEntry[] = [],
): CourseEntryError | null {
  const name = entry.name.trim();
  if (name.length < 1 || name.length > COURSE_NAME_MAX) return "name";
  if (others.some((o) => o.name.trim().toLowerCase() === name.toLowerCase())) return "duplicate";
  if (entry.holes !== 9 && entry.holes !== 18) return "holes";
  const [min, max] = PAR_RANGE[entry.holes];
  if (!Number.isInteger(entry.par) || entry.par < min || entry.par > max) return "par";
  return null;
}

/** 줄마다 오류(앞줄과 이름이 같으면 duplicate). 모두 null이고 1–8줄이면 보낼 수 있다 */
export function courseEntryErrors(entries: readonly CourseEntry[]): (CourseEntryError | null)[] {
  return entries.map((e, i) => courseEntryError(e, entries.slice(0, i)));
}

export function canSubmitCourses(entries: readonly CourseEntry[]): boolean {
  return (
    entries.length >= 1 &&
    entries.length <= COURSE_ENTRY_MAX &&
    courseEntryErrors(entries).every((e) => e === null)
  );
}

export type HoleCheck =
  | { total: number; status: "match" }
  | { total: number; status: "mismatch"; expected: number }
  | { total: number; status: "unknown" };

/** 코스 홀 합계와 공공데이터 홀 수 비교 (FR-B29 ① 경고만) */
export function holeCheck(entries: readonly CourseEntry[], holesTotal: number | null): HoleCheck {
  const total = entries.reduce((s, e) => s + (e.holes === 9 || e.holes === 18 ? e.holes : 0), 0);
  if (holesTotal === null || holesTotal <= 0) return { total, status: "unknown" };
  return total === holesTotal
    ? { total, status: "match" }
    : { total, status: "mismatch", expected: holesTotal };
}

/** 처음 보여 줄 줄: 공공데이터 홀 수가 9의 배수면 9홀 코스 그만큼, 18이면 18홀 한 줄, 모르면 9홀 두 줄 */
export function initialCourseEntries(holesTotal: number | null): CourseEntry[] {
  if (holesTotal === 18) return [{ name: "", holes: 18, par: 72 }];
  const n = holesTotal && holesTotal % 9 === 0 ? Math.min(holesTotal / 9, COURSE_ENTRY_MAX) : 2;
  return Array.from({ length: n }, () => ({ name: "", holes: 9, par: 36 }));
}

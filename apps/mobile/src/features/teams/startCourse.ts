// 조편성 시작 코스 표기: '레이크 OUT' · '밸리 IN' (T-055x B).
// team_sheet_groups.start_course 는 20자라서 마이그레이션 없이 이 문자열로 저장한다.
// 코스 이름 20자 + ' OUT'(4)는 넘치므로 이름은 16자까지 잘라 맞춘다. course_id+half 분리는 A+C.

import { MAX_COURSE_LENGTH } from './groupsForm';

export const COURSE_HALVES = ['OUT', 'IN'] as const;
export type CourseHalf = (typeof COURSE_HALVES)[number];

export type StartCourseParts =
  | { kind: 'named'; name: string; half: CourseHalf }
  | { kind: 'free'; value: string };

export function isHalfLabel(value: string): value is CourseHalf {
  return value === 'OUT' || value === 'IN';
}

/** DB·칩·공유에 쓰는 '코스명 OUT'. 코스 이름이 없거나 이미 OUT/IN이면 구간만 */
export function formatStartCourse(name: string, half: CourseHalf): string {
  const n = name.trim();
  if (!n || isHalfLabel(n)) return half;
  const suffix = ` ${half}`;
  const maxName = MAX_COURSE_LENGTH - suffix.length;
  return `${n.slice(0, Math.max(0, maxName))}${suffix}`;
}

export function parseStartCourse(
  raw: string,
  courseNames: readonly string[],
): StartCourseParts {
  const v = raw.trim();
  if (courseNames.length === 0) return { kind: 'free', value: v };

  if (!v) return { kind: 'named', name: courseNames[0]!, half: 'OUT' };
  if (isHalfLabel(v)) return { kind: 'named', name: courseNames[0]!, half: v };

  const m = /^(.*) (OUT|IN)$/.exec(v);
  if (m) {
    const name = m[1]!.trim();
    const half = m[2] as CourseHalf;
    if (courseNames.includes(name)) return { kind: 'named', name, half };
  }
  if (courseNames.includes(v)) return { kind: 'named', name: v, half: 'OUT' };
  return { kind: 'named', name: courseNames[0]!, half: 'OUT' };
}

function twoNonHalf(labels: readonly string[] | null | undefined): string[] | null {
  const [a, b] = labels ?? [];
  if (a && b && labels?.length === 2 && !isHalfLabel(a.trim()) && !isHalfLabel(b.trim())) {
    return [a.trim(), b.trim()];
  }
  return null;
}

/**
 * 고를 수 있는 코스 이름.
 * 골프장 등록 코스 → 장소 course_labels(OUT/IN이 아닌 이름) → 클럽 기본값(동/서 등).
 * 둘 다 OUT/IN이면 빈 목록 = 자유 입력 폴백.
 */
export function courseNamesFor(
  venueCourses: readonly string[] | null | undefined,
  placeLabels: readonly string[] | null | undefined,
  clubLabels?: readonly [string, string],
): string[] {
  const fromVenue = [
    ...new Set((venueCourses ?? []).map((s) => s.trim()).filter(Boolean)),
  ];
  if (fromVenue.length > 0) return fromVenue;
  return twoNonHalf(placeLabels) ?? twoNonHalf(clubLabels ?? null) ?? [];
}

/** 조별 티타임 채우기용 한 쌍: 1번 코스 OUT · 2번 코스 IN (없으면 클럽 기본값) */
export function startCoursePair(
  courseNames: readonly string[],
  fallback: readonly [string, string],
): readonly [string, string] {
  if (courseNames.length >= 2) {
    return [formatStartCourse(courseNames[0]!, 'OUT'), formatStartCourse(courseNames[1]!, 'IN')];
  }
  if (courseNames.length === 1) {
    return [formatStartCourse(courseNames[0]!, 'OUT'), formatStartCourse(courseNames[0]!, 'IN')];
  }
  const [a, b] = fallback;
  if (isHalfLabel(a) && isHalfLabel(b)) return fallback;
  return [formatStartCourse(a, 'OUT'), formatStartCourse(b, 'IN')];
}

/** 칩·표 머리: '07:30 · 레이크 OUT' (시각은 HH:mm, 로케일 오전/오후 아님) */
export function compactGroupMeta(tee: string, course: string): string {
  return [tee.trim(), course.trim()].filter(Boolean).join(' · ');
}

/**
 * 일정 상세 코스 줄 통일.
 * '솔빛레이크CC · 레이크/밸리' → '솔빛레이크CC · 레이크 OUT · 밸리 IN'
 * '솔빛CC · OUT/IN' 은 그대로.
 */
export function formatCourseNameDisplay(courseName: string): string {
  const trimmed = courseName.trim();
  const m = /^(.*) · (.+)\/(.+)$/.exec(trimmed);
  if (!m) return trimmed;
  const venue = m[1]!.trim();
  const a = m[2]!.trim();
  const b = m[3]!.trim();
  if (isHalfLabel(a) && isHalfLabel(b)) return trimmed;
  return `${venue} · ${formatStartCourse(a, 'OUT')} · ${formatStartCourse(b, 'IN')}`;
}

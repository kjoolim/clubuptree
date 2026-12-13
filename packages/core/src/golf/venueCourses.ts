/**
 * 골프장 코스 고르기 (FR-B28 ③, SCR-438a): 전반·후반 코스 → 라운드 이름·홀·파.
 * 서버 submit_golf_round(0069)는 holes·par가 고른 코스 합과 같은지만 다시 확인한다.
 */

export type VenueCourse = {
  id: string;
  name: string;
  holes: number;
  par: number;
  /** 선택. 없으면 파 미상 (T-048a) */
  hole_pars?: number[] | null;
};

export type CoursePick = {
  front: VenueCourse | null;
  back: VenueCourse | null;
};

export type CourseCombo = {
  /** 기록에 남기는 이름 복사본. 예: '솔빛레이크CC · 레이크/밸리' */
  label: string;
  holes: 9 | 18;
  par: number;
};

export const COURSE_LABEL_MAX = 80;

/**
 * 처음 고른 상태: 18홀 코스면 그 하나, 9홀 둘이 있으면 전반·후반.
 * 9홀 코스가 3개 이상(27홀 등)이면 비워 두고 전반·후반을 직접 고르게 한다 (SCR-438a).
 */
export function defaultCoursePick(courses: readonly VenueCourse[]): CoursePick {
  const first = courses[0];
  if (!first) return { front: null, back: null };
  if (first.holes === 18) return { front: first, back: null };
  const nines = courses.filter((c) => c.holes === 9);
  if (nines.length >= 3) return { front: null, back: null };
  const second = nines.find((c) => c.id !== first.id) ?? null;
  return { front: first, back: second };
}

/** 후반을 고를 수 있는지 (전반이 18홀이면 후반 없음) */
export function canPickBack(front: VenueCourse | null): boolean {
  return front !== null && front.holes === 9;
}

/** 전반을 바꾸면 후반이 맞지 않을 때 비운다 */
export function pickFront(pick: CoursePick, course: VenueCourse): CoursePick {
  return { front: course, back: canPickBack(course) && pick.back?.holes === 9 ? pick.back : null };
}

/** 후반 칩: 다시 누르면 비운다(9홀만) */
export function pickBack(pick: CoursePick, course: VenueCourse): CoursePick {
  if (!canPickBack(pick.front) || course.holes !== 9) return pick;
  return { front: pick.front, back: pick.back?.id === course.id ? null : course };
}

/**
 * 고른 코스 → 이름·홀·파. 코스를 안 골랐거나 합이 9·18홀이 아니면 null.
 * 코스가 하나뿐인 골프장은 골프장 이름만 쓴다.
 */
export function combineCourses(
  venueName: string,
  pick: CoursePick,
  courseCount: number,
): CourseCombo | null {
  const { front, back } = pick;
  if (!front) return null;
  const holes = front.holes + (back?.holes ?? 0);
  if (holes !== 9 && holes !== 18) return null;
  const par = front.par + (back?.par ?? 0);
  const courses = back ? `${front.name}/${back.name}` : front.name;
  const label = courseCount <= 1 && !back ? venueName : `${venueName} · ${courses}`;
  return { label: label.slice(0, COURSE_LABEL_MAX), holes, par };
}

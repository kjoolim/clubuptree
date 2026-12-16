import {
  buildScorecard,
  combineHolePars,
  holeMarkGlyph,
  summarizeHoleScores,
  type HoleMark,
  type Scorecard,
  type ScorecardBlock,
} from "@clubuptree/core";

import { formatStartCourse, type CourseHalf } from "../teams/startCourse";

/** SCR-204 스코어카드 표시 모델 (FR-B10·B14) */

export type ScorecardPlayer = {
  userId: string;
  name: string;
  holeScores: number[];
};

export type ScorecardMarkTone = "birdie" | "eagle" | "bogey" | "double" | "none";

export function markTone(mark: HoleMark | null): ScorecardMarkTone {
  switch (mark) {
    case "eagle_or_better":
      return "eagle";
    case "birdie":
      return "birdie";
    case "bogey":
      return "bogey";
    case "double_or_worse":
      return "double";
    default:
      return "none";
  }
}

export function resolveRoundHolePars(
  holes: 9 | 18,
  frontPars: number[] | null | undefined,
  backPars: number[] | null | undefined,
): number[] | null {
  return combineHolePars(frontPars, backPars, holes);
}

/** 필드 라운드에 OUT/IN 코스가 없으면 get_course_holes를 적용할 대상이 없다 (CLU-207) */
export function golfRoundNeedsCoursePick(round: {
  round_kind: string;
  holes: number;
  front_course_id?: string | null;
  back_course_id?: string | null;
}): boolean {
  if (round.round_kind !== "field") return false;
  if (!round.front_course_id) return true;
  if (round.holes === 18 && !round.back_course_id) return true;
  return false;
}

/**
 * 표시용 홀 파: 라운드 스냅샷 우선, 없으면 코스(get_course_holes) front/back 조합.
 * CLU-179 / FR-B10
 */
export function resolveDisplayHolePars(
  holes: 9 | 18,
  snapshot: readonly number[] | null | undefined,
  frontPars: number[] | null | undefined,
  backPars: number[] | null | undefined,
): number[] | null {
  if (snapshot != null && snapshot.length === holes) return [...snapshot];
  return resolveRoundHolePars(holes, frontPars, backPars);
}

/** 내 스코어 | 같은 조 세그먼트용 플레이어 필터 */
export function scorecardPlayersForSegment(
  players: ScorecardPlayer[],
  segment: "mine" | "group",
  myUserId: string | null | undefined,
): ScorecardPlayer[] {
  if (segment === "group") return players;
  if (!myUserId) return players.slice(0, 1);
  const mine = players.filter((p) => p.userId === myUserId);
  return mine.length ? mine : players.slice(0, 1);
}

export function playerScorecard(holeScores: number[], holePars: number[] | null): Scorecard {
  return buildScorecard(holeScores, holePars);
}

export function blockTotals(block: ScorecardBlock): {
  strokes: number;
  vsPar: number | null;
} {
  return { strokes: block.strokes, vsPar: block.vsPar };
}

export function summaryLine(
  holeScores: number[],
  holePars: number[] | null,
): { birdies: number; pars: number; bogeys: number; doubles: number } | null {
  if (!holeScores.length) return null;
  if (!holePars) return null;
  return summarizeHoleScores(holeScores, holePars);
}

/** 스코어카드 블록 제목: 코스 있으면 '레이크 OUT', 없으면 '전반 (OUT)' */
export function scorecardBlockTitle(
  half: CourseHalf,
  courseName: string | null | undefined,
  fallback: string,
): string {
  const name = courseName?.trim();
  return name ? formatStartCourse(name, half) : fallback;
}

/** 화면 셀 표시는 숫자만. 마크는 도형(색+모양)으로 구분 (refresh/Scorecard) */
export function cellLabel(strokes: number, mark: HoleMark | null): string {
  const g = holeMarkGlyph(mark);
  return g ? `${g}${strokes}` : String(strokes);
}

export function cellDisplayStrokes(strokes: number): string {
  return String(strokes);
}

export { holeMarkGlyph };

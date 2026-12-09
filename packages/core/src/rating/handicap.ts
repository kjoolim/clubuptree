/** 골프 클럽 핸디캡 (docs/04_DATA_MODEL §5.2, PRD 6.1). 순수 함수 — 외부 의존 없음. */

import { round1 } from './elo.js';

export type GolfRoundKind = 'screen' | 'field';

export type GolfRoundInput = {
  /** 시간순(오래된 것 먼저) */
  playedAt: string | number | Date;
  kind: GolfRoundKind;
  holes: 9 | 18;
  gross: number;
  par: number;
  courseRating?: number | null;
  slopeRating?: number | null;
  /** 멀리건 등 로컬룰 사용 */
  usedLocalRules?: boolean;
};

export type HandicapComputeOptions = {
  /** club_settings.golf_handicap_uses_local_rules — false면 로컬룰 라운드 제외 */
  usesLocalRules?: boolean;
};

export type HandicapResult = {
  value: number | null;
  provisional: boolean;
  /** 실제 반영된 18홀 환산 차이값 (시간순) */
  differentials: number[];
  usedCount: number;
};

/** WHS 소수 라운드 표: n(보유 18홀 환산 수) → { count, adjustment } */
export function whsSelection(n: number): { count: number; adjustment: number } | null {
  if (n < 3) return null;
  if (n === 3) return { count: 1, adjustment: -2 };
  if (n === 4) return { count: 1, adjustment: -1 };
  if (n === 5) return { count: 1, adjustment: 0 };
  if (n === 6) return { count: 2, adjustment: -1 };
  if (n <= 8) return { count: 2, adjustment: 0 };
  if (n <= 11) return { count: 3, adjustment: 0 };
  if (n <= 14) return { count: 4, adjustment: 0 };
  if (n <= 16) return { count: 5, adjustment: 0 };
  if (n <= 18) return { count: 6, adjustment: 0 };
  if (n === 19) return { count: 7, adjustment: 0 };
  return { count: 8, adjustment: 0 };
}

/** 단일 라운드 차이값. course_rating·slope 있으면 WHS 공식. */
export function roundDifferential(r: {
  gross: number;
  par: number;
  courseRating?: number | null;
  slopeRating?: number | null;
}): number {
  if (
    r.courseRating != null &&
    r.slopeRating != null &&
    Number.isFinite(r.courseRating) &&
    Number.isFinite(r.slopeRating) &&
    r.slopeRating !== 0
  ) {
    return (113 / r.slopeRating) * (r.gross - r.courseRating);
  }
  return r.gross - r.par;
}

function toTime(v: string | number | Date): number {
  if (v instanceof Date) return v.getTime();
  if (typeof v === 'number') return v;
  return Date.parse(v);
}

/**
 * 9홀 2개를 시간순으로 짝지어 18홀 1개 차이값으로 합산.
 * 홀수 개 9홀은 대기(합산 불가) → 반환 배열에 포함하지 않음.
 */
export function combineNineHoleDifferentials(
  nines: { playedAt: number; differential: number }[],
): number[] {
  const sorted = [...nines].sort((a, b) => a.playedAt - b.playedAt);
  const out: number[] = [];
  for (let i = 0; i + 1 < sorted.length; i += 2) {
    out.push(sorted[i]!.differential + sorted[i + 1]!.differential);
  }
  return out;
}

/**
 * 스크린·필드 각각 독립 계산.
 * 입력 rounds는 시간순(오래된 것 먼저) 권장. 내부에서 정렬한다.
 */
export function computeClubHandicap(
  rounds: GolfRoundInput[],
  kind: GolfRoundKind,
  options: HandicapComputeOptions = {},
): HandicapResult {
  const usesLocalRules = options.usesLocalRules ?? false;
  const filtered = rounds
    .filter((r) => r.kind === kind)
    .filter((r) => usesLocalRules || !r.usedLocalRules)
    .map((r) => ({
      playedAt: toTime(r.playedAt),
      holes: r.holes,
      differential: roundDifferential(r),
    }))
    .sort((a, b) => a.playedAt - b.playedAt);

  const eighteens: { playedAt: number; differential: number }[] = [];
  const nines: { playedAt: number; differential: number }[] = [];
  for (const r of filtered) {
    if (r.holes === 9) nines.push(r);
    else eighteens.push(r);
  }

  const combinedNines = combineNineHoleDifferentials(nines);
  // 9홀 합산 결과는 짝의 두 번째(나중) 시각에 붙인 것으로 취급 — 최근 20개 선택용
  const nineAsEighteen: { playedAt: number; differential: number }[] = [];
  const sortedNines = [...nines].sort((a, b) => a.playedAt - b.playedAt);
  for (let i = 0; i + 1 < sortedNines.length; i += 2) {
    nineAsEighteen.push({
      playedAt: sortedNines[i + 1]!.playedAt,
      differential: combinedNines[i / 2]!,
    });
  }

  const all18 = [...eighteens, ...nineAsEighteen].sort((a, b) => a.playedAt - b.playedAt);
  // 최근 20개만
  const window = all18.length > 20 ? all18.slice(all18.length - 20) : all18;
  const diffs = window.map((x) => x.differential);
  const sel = whsSelection(diffs.length);
  if (!sel) {
    return { value: null, provisional: true, differentials: diffs, usedCount: 0 };
  }

  const lowest = [...diffs].sort((a, b) => a - b).slice(0, sel.count);
  const avg = lowest.reduce((s, x) => s + x, 0) / lowest.length + sel.adjustment;
  return {
    value: round1(avg),
    provisional: false,
    differentials: diffs,
    usedCount: sel.count,
  };
}

/** 테스트·간편 API: 이미 계산된 18홀 차이값 배열(시간순)로 핸디캡 */
export function handicapFromDifferentials(differentials: number[]): number | null {
  const window =
    differentials.length > 20
      ? differentials.slice(differentials.length - 20)
      : differentials;
  const sel = whsSelection(window.length);
  if (!sel) return null;
  const lowest = [...window].sort((a, b) => a - b).slice(0, sel.count);
  const avg = lowest.reduce((s, x) => s + x, 0) / lowest.length + sel.adjustment;
  return round1(avg);
}

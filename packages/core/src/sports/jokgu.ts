/** 족구 세트 규칙 검증 (클럽 설정 + FR-B20). */

export type JokguRules = {
  pointsPerSet: number;
  setsToWin: number;
  /** null이면 듀스 상한 없음 */
  deuceCap: number | null;
};

export type JokguSetScore = {
  setNo: number;
  side1: number;
  side2: number;
};

export type JokguValidation =
  | { ok: true }
  | { ok: false; reason: 'SET_INCOMPLETE' | 'DEUCE_CAP' | 'INVALID_SCORE' | 'SERIES_OVER' };

function setWinner(side1: number, side2: number, rules: JokguRules): 1 | 2 | null {
  const need = rules.pointsPerSet;
  const lead = Math.abs(side1 - side2);
  const max = Math.max(side1, side2);
  if (max < need) return null;
  if (max === need && lead >= 2) return side1 > side2 ? 1 : 2;
  if (max > need) {
    if (rules.deuceCap != null && max > rules.deuceCap) return null;
    if (lead >= 2) return side1 > side2 ? 1 : 2;
    if (rules.deuceCap != null && max === rules.deuceCap && lead >= 1) {
      return side1 > side2 ? 1 : 2;
    }
    return null;
  }
  return null;
}

/** 단일 세트 점수가 규칙상 종료 가능한지 */
export function isCompleteSet(set: JokguSetScore, rules: JokguRules): boolean {
  return setWinner(set.side1, set.side2, rules) != null;
}

export function validateJokguMatch(
  sets: JokguSetScore[],
  rules: JokguRules,
): JokguValidation {
  if (sets.length === 0) return { ok: false, reason: 'SET_INCOMPLETE' };
  const ordered = [...sets].sort((a, b) => a.setNo - b.setNo);
  let w1 = 0;
  let w2 = 0;
  for (const s of ordered) {
    if (s.side1 < 0 || s.side2 < 0) return { ok: false, reason: 'INVALID_SCORE' };
    if (rules.deuceCap != null && (s.side1 > rules.deuceCap || s.side2 > rules.deuceCap)) {
      return { ok: false, reason: 'DEUCE_CAP' };
    }
    if (w1 >= rules.setsToWin || w2 >= rules.setsToWin) {
      return { ok: false, reason: 'SERIES_OVER' };
    }
    const w = setWinner(s.side1, s.side2, rules);
    if (w == null) return { ok: false, reason: 'SET_INCOMPLETE' };
    if (w === 1) w1 += 1;
    else w2 += 1;
  }
  if (w1 < rules.setsToWin && w2 < rules.setsToWin) {
    return { ok: false, reason: 'SET_INCOMPLETE' };
  }
  return { ok: true };
}

/** 끝난 세트의 승리 쪽. 아직 안 끝났거나 규칙에 맞지 않으면 null */
export function jokguSetWinner(set: JokguSetScore, rules: JokguRules): 1 | 2 | null {
  if (set.side1 < 0 || set.side2 < 0) return null;
  return setWinner(set.side1, set.side2, rules);
}

export type JokguSeriesSummary = {
  wins1: number;
  wins2: number;
  /** 한쪽이 선승 세트 수에 닿았으면 그 쪽 */
  decidedBy: 1 | 2 | null;
};

/** 앞에서부터 끝난 세트만 센다. 끝나지 않은 세트를 만나면 거기서 멈춘다 */
export function summarizeJokguSets(sets: JokguSetScore[], rules: JokguRules): JokguSeriesSummary {
  let wins1 = 0;
  let wins2 = 0;
  for (const s of [...sets].sort((a, b) => a.setNo - b.setNo)) {
    if (wins1 >= rules.setsToWin || wins2 >= rules.setsToWin) break;
    const w = jokguSetWinner(s, rules);
    if (w == null) break;
    if (w === 1) wins1 += 1;
    else wins2 += 1;
  }
  const decidedBy = wins1 >= rules.setsToWin ? 1 : wins2 >= rules.setsToWin ? 2 : null;
  return { wins1, wins2, decidedBy };
}

export function matchWinnerSide(
  sets: JokguSetScore[],
  rules: JokguRules,
): 1 | 2 | null {
  const v = validateJokguMatch(sets, rules);
  if (!v.ok) return null;
  let w1 = 0;
  let w2 = 0;
  for (const s of [...sets].sort((a, b) => a.setNo - b.setNo)) {
    const w = setWinner(s.side1, s.side2, rules)!;
    if (w === 1) w1 += 1;
    else w2 += 1;
  }
  return w1 > w2 ? 1 : 2;
}

import {
  jokguSetWinner,
  summarizeJokguSets,
  validateJokguMatch,
  type JokguRules,
  type JokguSetScore,
  type JokguValidation,
} from '@clubuptree/core';

import { addDays, utcToZoned, zonedToUtc } from '../../lib/datetime';

export type Side = 1 | 2;
export type SetRow = { s1: number; s2: number };
/** 회원 id → 팀 (FR-B20 족구 입력 SCR-202) */
export type SideAssignment = Record<string, Side>;

const EMPTY_SET: SetRow = { s1: 0, s2: 0 };

export function toCoreSets(sets: SetRow[]): JokguSetScore[] {
  return sets.map((s, i) => ({ setNo: i + 1, side1: s.s1, side2: s.s2 }));
}

export function setWinner(set: SetRow, rules: JokguRules): Side | null {
  return jokguSetWinner({ setNo: 1, side1: set.s1, side2: set.s2 }, rules);
}

function isEmpty(set: SetRow | undefined): boolean {
  return !!set && set.s1 === 0 && set.s2 === 0;
}

/**
 * 선승이 정해지면 뒤에 남은 빈 세트를 지우고, 아직 안 정해졌는데 마지막 세트가 끝났으면
 * 빈 세트를 하나 붙인다. 점수가 들어간 세트는 지우지 않는다(검증이 SERIES_OVER로 알린다).
 */
export function normalizeSets(sets: SetRow[], rules: JokguRules): SetRow[] {
  const base = sets.length > 0 ? sets : [EMPTY_SET];
  const { wins1, wins2, decidedBy } = summarizeJokguSets(toCoreSets(base), rules);
  if (decidedBy != null) {
    const out = [...base];
    while (out.length > 1 && isEmpty(out[out.length - 1])) out.pop();
    return out;
  }
  return wins1 + wins2 === base.length ? [...base, EMPTY_SET] : base;
}

/** 점수 한 칸 올리기·내리기. 세트가 막 끝나면 다음 빈 세트로 넘어간다 */
export function bumpScore(
  state: { sets: SetRow[]; active: number },
  side: Side,
  delta: 1 | -1,
  rules: JokguRules,
): { sets: SetRow[]; active: number } {
  const current = state.sets[state.active];
  if (!current) return state;
  const key = side === 1 ? 's1' : 's2';
  const nextValue = current[key] + delta;
  if (nextValue < 0) return state;
  if (rules.deuceCap != null && nextValue > rules.deuceCap) return state;
  const updated = { ...current, [key]: nextValue };
  const sets = normalizeSets(
    state.sets.map((row, i) => (i === state.active ? updated : row)),
    rules,
  );
  const justFinished = setWinner(current, rules) == null && setWinner(updated, rules) != null;
  let active = Math.min(state.active, sets.length - 1);
  if (justFinished && isEmpty(sets[state.active + 1])) active = state.active + 1;
  return { sets, active };
}

export function removeSet(
  state: { sets: SetRow[]; active: number },
  index: number,
  rules: JokguRules,
): { sets: SetRow[]; active: number } {
  if (state.sets.length <= 1) return state;
  const sets = normalizeSets(
    state.sets.filter((_, i) => i !== index),
    rules,
  );
  return { sets, active: Math.min(Math.max(0, index - 1), sets.length - 1) };
}

export type JokguScoreState = {
  validation: JokguValidation;
  wins1: number;
  wins2: number;
  winner: Side | null;
};

export function scoreState(sets: SetRow[], rules: JokguRules): JokguScoreState {
  const core = toCoreSets(sets);
  const validation = validateJokguMatch(core, rules);
  const { wins1, wins2, decidedBy } = summarizeJokguSets(core, rules);
  return { validation, wins1, wins2, winner: validation.ok ? decidedBy : null };
}

export function sideMembers(assignment: SideAssignment, side: Side): string[] {
  return Object.entries(assignment)
    .filter(([, s]) => s === side)
    .map(([id]) => id);
}

export function assignmentFromTeams(side1: string[], side2: string[]): SideAssignment {
  const out: SideAssignment = {};
  for (const id of side1) out[id] = 1;
  for (const id of side2) out[id] = 2;
  return out;
}

/** 같은 팀을 다시 누르면 뺀다 */
export function toggleSide(assignment: SideAssignment, userId: string, side: Side): SideAssignment {
  const next = { ...assignment };
  if (next[userId] === side) delete next[userId];
  else next[userId] = side;
  return next;
}

export type TeamCheck = { ok: true } | { ok: false; reason: 'needBoth' | 'tooMany' };

export function checkTeams(assignment: SideAssignment, maxPerSide: number): TeamCheck {
  const n1 = sideMembers(assignment, 1).length;
  const n2 = sideMembers(assignment, 2).length;
  if (n1 < 1 || n2 < 1) return { ok: false, reason: 'needBoth' };
  if (n1 > maxPerSide || n2 > maxPerSide) return { ok: false, reason: 'tooMany' };
  return { ok: true };
}

/** 누구에게 확인 요청이 가는지 — submit_jokgu_match 알림 대상과 같다 */
export type ConfirmTarget = { kind: 'admin' } | { kind: 'side'; side: Side } | { kind: 'both' };

export function confirmTarget(
  assignment: SideAssignment,
  myId: string | undefined,
  isAdmin: boolean,
): ConfirmTarget {
  if (isAdmin) return { kind: 'admin' };
  const mine = myId ? assignment[myId] : undefined;
  if (mine === 1) return { kind: 'side', side: 2 };
  if (mine === 2) return { kind: 'side', side: 1 };
  return { kind: 'both' };
}

/** 사용자 시간대 기준 오늘 [시작, 내일 시작) — UTC ISO */
export function todayRange(now: Date, timeZone: string): { from: string; to: string } {
  const { date } = utcToZoned(now, timeZone);
  const from = zonedToUtc(date, '00:00', timeZone) ?? now;
  const to = zonedToUtc(addDays(date, 1), '00:00', timeZone) ?? now;
  return { from: from.toISOString(), to: to.toISOString() };
}

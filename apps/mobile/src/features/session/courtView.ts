import type { SessionFormat, SessionGame, SessionGameEdit, ScorePair } from './api';

/**
 * 코트 화면 목업: "25점 1게임 · 듀스 30".
 * 라벨에 이미 듀스가 있으면 그대로, 없고 deuce_cap만 있으면 붙인다(T-133 중복 메타 방지).
 */
export function formatDisplay(format: SessionFormat, deuceLabel?: (cap: number) => string): string {
  const cap = format.deuce_cap;
  if (cap == null || /듀스|deuce/i.test(format.label)) return format.label;
  if (deuceLabel) return `${format.label} · ${deuceLabel(cap)}`;
  return format.label;
}

/** 헤더 경과 "7:42" */
export function formatElapsed(startedAt: string | null | undefined, nowMs: number): string {
  if (!startedAt) return '0:00';
  const sec = Math.max(0, Math.floor((nowMs - Date.parse(startedAt)) / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** 현재 세트 점수 (없으면 0-0) */
export function currentSetScores(scores: ScorePair[]): ScorePair {
  if (scores.length === 0) return { t1: 0, t2: 0 };
  return scores[scores.length - 1] ?? { t1: 0, t2: 0 };
}

export function withBumpedScore(scores: ScorePair[], side: 1 | 2, delta: number): ScorePair[] {
  const cur = currentSetScores(scores);
  const next: ScorePair = {
    t1: Math.max(0, cur.t1 + (side === 1 ? delta : 0)),
    t2: Math.max(0, cur.t2 + (side === 2 ? delta : 0)),
  };
  if (scores.length === 0) return [next];
  return [...scores.slice(0, -1), next];
}

/** 낙관적 점수 vs 서버 점수 비교용 (세트 점수 합) */
export function scorePointsTotal(scores: ScorePair[]): number {
  return scores.reduce((sum, s) => sum + s.t1 + s.t2, 0);
}

/**
 * 늦게 도착한 재조회인지. updated_at이 이미 적용한 게임보다 과거면 true.
 * 둘 중 하나가 없으면 과거로 보지 않는다 (FLOW-21: 옛 점수가 새 점수를 덮지 않게).
 */
export function isOlderGameUpdatedAt(
  incoming: string | null | undefined,
  current: string | null | undefined,
): boolean {
  if (!incoming || !current) return false;
  const nextMs = Date.parse(incoming);
  const prevMs = Date.parse(current);
  if (Number.isNaN(nextMs) || Number.isNaN(prevMs)) return false;
  return nextMs < prevMs;
}

type ScoreEditSummary = {
  editorId: string;
  from: ScorePair;
  to: ScorePair;
  atMs: number;
};

/** 최근 점수 변경 (목업: 조현우 18:16 → 19:16) */
export function latestScoreEdit(edits: SessionGameEdit[]): ScoreEditSummary | null {
  for (const e of edits) {
    const before = e.before.scores;
    const after = e.after.scores;
    if (!Array.isArray(before) || !Array.isArray(after) || after.length === 0) continue;
    const b = (before[before.length - 1] ?? { t1: 0, t2: 0 }) as ScorePair;
    const a = (after[after.length - 1] ?? { t1: 0, t2: 0 }) as ScorePair;
    if (b.t1 === a.t1 && b.t2 === a.t2) continue;
    return {
      editorId: e.edited_by,
      from: { t1: Number(b.t1) || 0, t2: Number(b.t2) || 0 },
      to: { t1: Number(a.t1) || 0, t2: Number(a.t2) || 0 },
      atMs: Date.parse(e.created_at),
    };
  }
  return null;
}

export function relativeAgoSec(atMs: number, nowMs: number): number {
  return Math.max(0, Math.floor((nowMs - atMs) / 1000));
}

export function courtHeaderLabel(
  game: SessionGame,
  courtLabel: string,
): { court: string; phase: 'called' | 'playing' | 'finished' | 'other' } {
  if (game.status === 'called') return { court: courtLabel, phase: 'called' };
  if (game.status === 'playing') return { court: courtLabel, phase: 'playing' };
  if (game.status === 'finished') return { court: courtLabel, phase: 'finished' };
  return { court: courtLabel, phase: 'other' };
}

export function canEditScores(input: {
  sessionStatus: 'open' | 'closed';
  lockedAt: string | null;
  gameStatus: SessionGame['status'];
  meId: string;
  team1: string[];
  team2: string[];
  isAdmin: boolean;
  myPlayerState: 'in' | 'resting' | 'out' | 'absent';
}): { ok: boolean; lockedAdminOnly: boolean } {
  const participant = input.team1.includes(input.meId) || input.team2.includes(input.meId);
  if (input.lockedAt || input.sessionStatus === 'closed') {
    return { ok: input.isAdmin, lockedAdminOnly: true };
  }
  if (input.gameStatus !== 'playing' && input.gameStatus !== 'finished') {
    return { ok: false, lockedAdminOnly: false };
  }
  if (input.isAdmin) return { ok: true, lockedAdminOnly: false };
  if (!participant) return { ok: false, lockedAdminOnly: false };
  if (input.myPlayerState !== 'in' && input.myPlayerState !== 'resting') {
    return { ok: false, lockedAdminOnly: false };
  }
  return { ok: true, lockedAdminOnly: false };
}

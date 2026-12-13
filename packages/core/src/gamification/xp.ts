/**
 * XP·레벨 (FR-C01, docs/01_PRD XP 표, 04 §6, 08 TC-CORE-XP).
 * 순수 함수 — 외부 의존 없음. DB `award_xp`와 같은 규칙을 공유한다.
 */

export type XpRuleKey =
  | 'rsvp'
  | 'attend'
  | 'match_confirmed'
  | 'confirm_other'
  | 'win'
  | 'personal_best'
  | 'streak4';

export type XpRule = {
  key: XpRuleKey;
  amount: number;
  /** null이면 일일 한도 없음 (대상별 unique로만 제한) */
  dailyCap: number | null;
};

/** PRD 5장 C 표 기본값 */
export const DEFAULT_XP_RULES: readonly XpRule[] = [
  { key: 'rsvp', amount: 5, dailyCap: null },
  { key: 'attend', amount: 30, dailyCap: null },
  { key: 'match_confirmed', amount: 20, dailyCap: 5 },
  { key: 'confirm_other', amount: 10, dailyCap: 5 },
  { key: 'win', amount: 10, dailyCap: null },
  { key: 'personal_best', amount: 50, dailyCap: null },
  { key: 'streak4', amount: 100, dailyCap: null },
] as const;

export const MAX_LEVEL = 50;

/**
 * 레벨 L에 도달하는 데 필요한 누적 XP (L=1 → 0).
 * 곡선: floor(80 × (L−1)^1.75) — 파일럿 활동량에 맞춰 완만하게.
 */
export function xpRequiredForLevel(level: number): number {
  const L = Math.floor(level);
  if (!Number.isFinite(L) || L <= 1) return 0;
  const capped = Math.min(L, MAX_LEVEL);
  return Math.floor(80 * (capped - 1) ** 1.75);
}

/** 1~MAX_LEVEL 임계값 시드 (DB level_thresholds와 동일) */
export function buildLevelThresholds(): { level: number; xpRequired: number }[] {
  const rows: { level: number; xpRequired: number }[] = [];
  for (let level = 1; level <= MAX_LEVEL; level += 1) {
    rows.push({ level, xpRequired: xpRequiredForLevel(level) });
  }
  return rows;
}

/** 누적 XP로 현재 레벨 (최대 MAX_LEVEL) */
export function levelFromXp(
  xp: number,
  thresholds: readonly { level: number; xpRequired: number }[] = buildLevelThresholds(),
): number {
  const sorted = [...thresholds].sort((a, b) => a.level - b.level);
  let level = 1;
  for (const row of sorted) {
    if (xp >= row.xpRequired) level = row.level;
    else break;
  }
  return Math.min(level, MAX_LEVEL);
}

export type ApplyXpAwardInput = {
  currentXp: number;
  currentLevel: number;
  ruleAmount: number;
  /** 오늘(클럽/사용자 일 경계) 이미 지급된 같은 rule 횟수 */
  dailyAwardedCount: number;
  dailyCap: number | null;
  /** 같은 (club, user, rule, ref) 이미 지급됨 */
  alreadyAwardedForRef: boolean;
  thresholds?: readonly { level: number; xpRequired: number }[];
};

export type ApplyXpAwardResult = {
  awarded: number;
  xp: number;
  level: number;
  leveledUp: boolean;
  oldLevel: number;
  skippedReason: 'duplicate' | 'daily_cap' | null;
};

/**
 * 한 건의 XP 지급 판정 (중복·일일 한도·레벨업).
 * DB `award_xp`와 같은 분기.
 */
export function applyXpAward(input: ApplyXpAwardInput): ApplyXpAwardResult {
  const oldLevel = input.currentLevel;
  const thresholds = input.thresholds ?? buildLevelThresholds();

  if (input.alreadyAwardedForRef) {
    return {
      awarded: 0,
      xp: input.currentXp,
      level: oldLevel,
      leveledUp: false,
      oldLevel,
      skippedReason: 'duplicate',
    };
  }

  if (input.dailyCap != null && input.dailyAwardedCount >= input.dailyCap) {
    return {
      awarded: 0,
      xp: input.currentXp,
      level: oldLevel,
      leveledUp: false,
      oldLevel,
      skippedReason: 'daily_cap',
    };
  }

  const awarded = Math.max(0, Math.floor(input.ruleAmount));
  const xp = input.currentXp + awarded;
  const level = levelFromXp(xp, thresholds);
  return {
    awarded,
    xp,
    level,
    leveledUp: level > oldLevel,
    oldLevel,
    skippedReason: null,
  };
}

/**
 * 최근 4주(오래된→최신) 출석 여부. 모두 true면 streak4 지급 대상.
 * 주 단위·사용자 타임존 기준 집계 결과를 인자로 받는다.
 */
export function hasFourWeekAttendanceStreak(weeksWithAttendance: readonly boolean[]): boolean {
  if (weeksWithAttendance.length < 4) return false;
  const last4 = weeksWithAttendance.slice(-4);
  return last4.length === 4 && last4.every(Boolean);
}

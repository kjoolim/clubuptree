/**
 * 배지 판정 (FR-C02, 04 §6, 08 TC-CORE-BDG).
 * 순수 함수 — DB `try_award_badge` / 트리거와 같은 규칙을 공유한다.
 */

export type BadgeCode =
  | 'first_match'
  | 'attend_10'
  | 'streak_4w'
  | 'life_best'
  | 'win_10_row';

export type BadgeSport = 'golf' | 'jokgu' | 'badminton' | null;

export type BadgeRuleJson =
  | { type: 'first_match' }
  | { type: 'attend_count'; count: number }
  | { type: 'attend_streak_weeks'; weeks: number }
  | { type: 'life_best'; sport: 'golf' }
  | { type: 'win_streak'; count: number };

export type BadgeDef = {
  code: BadgeCode;
  sport: BadgeSport;
  nameKey: string;
  descKey: string;
  icon: string;
  rule: BadgeRuleJson;
};

/** PRD·04 시드와 동일 */
export const DEFAULT_BADGES: readonly BadgeDef[] = [
  {
    code: 'first_match',
    sport: null,
    nameKey: 'badges.first_match.name',
    descKey: 'badges.first_match.desc',
    icon: 'first_match',
    rule: { type: 'first_match' },
  },
  {
    code: 'attend_10',
    sport: null,
    nameKey: 'badges.attend_10.name',
    descKey: 'badges.attend_10.desc',
    icon: 'attend_10',
    rule: { type: 'attend_count', count: 10 },
  },
  {
    code: 'streak_4w',
    sport: null,
    nameKey: 'badges.streak_4w.name',
    descKey: 'badges.streak_4w.desc',
    icon: 'streak_4w',
    rule: { type: 'attend_streak_weeks', weeks: 4 },
  },
  {
    code: 'life_best',
    sport: 'golf',
    nameKey: 'badges.life_best.name',
    descKey: 'badges.life_best.desc',
    icon: 'life_best',
    rule: { type: 'life_best', sport: 'golf' },
  },
  {
    code: 'win_10_row',
    sport: 'jokgu',
    nameKey: 'badges.win_10_row.name',
    descKey: 'badges.win_10_row.desc',
    icon: 'win_10_row',
    rule: { type: 'win_streak', count: 10 },
  },
] as const;

export type BadgeEvalInput = {
  /** 이미 보유한 배지 코드 */
  owned: readonly BadgeCode[];
  confirmedMatchCount: number;
  attendanceCount: number;
  /** 최근 4주(오래된→최신) 출석 여부 — streak_4w */
  weeksWithAttendance: readonly boolean[];
  /**
   * 방금 확정된 골프 gross. null이면 life_best 미평가.
   * previousBestGross: 이번 경기 제외 최저 타수 (없으면 null).
   */
  golfGross: number | null;
  previousBestGross: number | null;
  /** 최근 확정 경기부터의 연속 승 수 (방금 포함) */
  currentWinStreak: number;
};

export type FeedKind = 'badge' | 'life_best' | 'win_streak';

export type BadgeEvalResult = {
  code: BadgeCode;
  /** user_badges에 새로 넣을지 (이미 있으면 false) */
  award: boolean;
  /**
   * 피드·알림용 이벤트.
   * 배지는 1회만 지급해도 라이프 베스트·연승 달성은 다시 emit 가능 (TC-CORE-BDG-02·03).
   */
  emitFeed: boolean;
  feedKind: FeedKind | null;
};

function owns(owned: readonly BadgeCode[], code: BadgeCode): boolean {
  return owned.includes(code);
}

/**
 * 골프 라이프 베스트 갱신 여부.
 * 동점(같거나 나쁨)은 갱신 아님. 낮을수록 좋음.
 */
export function isGolfLifeBest(
  gross: number | null,
  previousBest: number | null,
): boolean {
  if (gross == null || !Number.isFinite(gross)) return false;
  if (previousBest == null) return true;
  return gross < previousBest;
}

/**
 * 연승 배지·피드: streak가 threshold에 도달한 순간(정확히 threshold)에 emit.
 * 이미 보유해도 피드는 다시 (패배 후 재달성).
 */
export function winStreakReached(currentWinStreak: number, threshold: number): boolean {
  return currentWinStreak === threshold;
}

/** 카탈로그 전체 판정 (조건 미충족 코드는 결과에서 제외) */
export function evaluateBadges(
  input: BadgeEvalInput,
  catalog: readonly BadgeDef[] = DEFAULT_BADGES,
): BadgeEvalResult[] {
  const out: BadgeEvalResult[] = [];

  for (const def of catalog) {
    const already = owns(input.owned, def.code);
    let met = false;
    let emitFeed = false;
    let feedKind: FeedKind | null = null;

    switch (def.rule.type) {
      case 'first_match':
        met = input.confirmedMatchCount >= 1;
        if (met && !already) {
          emitFeed = true;
          feedKind = 'badge';
        }
        break;
      case 'attend_count':
        met = input.attendanceCount >= def.rule.count;
        if (met && !already) {
          emitFeed = true;
          feedKind = 'badge';
        }
        break;
      case 'attend_streak_weeks': {
        const need = def.rule.weeks;
        const weeks = input.weeksWithAttendance;
        met =
          weeks.length >= need &&
          weeks.slice(-need).every(Boolean);
        if (met && !already) {
          emitFeed = true;
          feedKind = 'badge';
        }
        break;
      }
      case 'life_best':
        met = isGolfLifeBest(input.golfGross, input.previousBestGross);
        if (met) {
          emitFeed = true;
          feedKind = 'life_best';
        }
        break;
      case 'win_streak':
        met = input.currentWinStreak >= def.rule.count;
        if (winStreakReached(input.currentWinStreak, def.rule.count)) {
          emitFeed = true;
          feedKind = 'win_streak';
        }
        break;
      default: {
        const _exhaustive: never = def.rule;
        void _exhaustive;
        break;
      }
    }

    const award = met && !already;
    if (!award && !emitFeed) continue;

    out.push({
      code: def.code,
      award,
      emitFeed,
      feedKind: emitFeed ? feedKind : null,
    });
  }

  return out;
}

/** 대표 배지 선택 검증 (≤3, 중복 없음, 보유분만) */
export function validateFeaturedBadgeIds(
  selectedIds: readonly string[],
  ownedIds: readonly string[],
  max = 3,
): { ok: true } | { ok: false; reason: 'too_many' | 'duplicate' | 'not_owned' } {
  if (selectedIds.length > max) return { ok: false, reason: 'too_many' };
  const seen = new Set<string>();
  const owned = new Set(ownedIds);
  for (const id of selectedIds) {
    if (seen.has(id)) return { ok: false, reason: 'duplicate' };
    seen.add(id);
    if (!owned.has(id)) return { ok: false, reason: 'not_owned' };
  }
  return { ok: true };
}

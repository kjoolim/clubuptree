/** FR-H02·H03 시상 배정·중복 방지 순수 계산 */

export type AwardCooldownUnit = 'months' | 'days' | 'season' | 'year';

export type AwardDedupe = {
  max_per_event?: number;
  same_award_cooldown?: { unit: AwardCooldownUnit; value?: number };
  /** true면 같은 group_key 상은 대회당 1개만 */
  group_once_per_event?: boolean;
  max_per_year?: number;
};

export type AwardTypeInput = {
  id: string;
  name: string;
  method: 'rank' | 'stat' | 'manual';
  criteria: {
    metric?: 'gross' | 'net';
    rank?: number;
    stat?: string;
    order?: 'asc' | 'desc';
  };
  priority: number;
  group_key?: string | null;
  dedupe?: AwardDedupe;
  active?: boolean;
};

export type AwardHistoryEntry = {
  user_id: string;
  award_type_id: string;
  granted_at: string | Date;
};

export type ManualAwardPick = {
  award_type_id: string;
  user_id: string;
};

export type StandingLine = {
  user_id: string;
  rank: number;
};

export type StatLine = {
  user_id: string;
  value: number;
};

export type AssignAwardsInput = {
  event_date: string | Date;
  award_types: AwardTypeInput[];
  gross_standings: StandingLine[];
  net_standings: StandingLine[];
  stats?: Record<string, StatLine[]>;
  history: AwardHistoryEntry[];
  manual?: ManualAwardPick[];
};

export type SkipReasonCode =
  | 'max_per_event'
  | 'same_award_cooldown'
  | 'group_once_per_event'
  | 'max_per_year';

export type SkippedCandidate = {
  user_id: string;
  reason: SkipReasonCode;
  detail?: string;
};

export type AwardAssignment = {
  award_type_id: string;
  user_id: string | null;
  basis: Record<string, unknown>;
  skipped: SkippedCandidate[];
  warnings: string[];
};

export type AssignAwardsResult = {
  assignments: AwardAssignment[];
};

function eventYear(d: Date): number {
  return d.getUTCFullYear();
}

function parseDate(v: string | Date): Date {
  return v instanceof Date ? v : new Date(v);
}

function monthDiff(from: Date, to: Date): number {
  return (to.getUTCFullYear() - from.getUTCFullYear()) * 12 + (to.getUTCMonth() - from.getUTCMonth());
}

function isCoolingDown(
  awardTypeId: string,
  userId: string,
  eventDate: Date,
  history: AwardHistoryEntry[],
  cooldown: NonNullable<AwardDedupe['same_award_cooldown']>,
): boolean {
  for (const h of history) {
    if (h.user_id !== userId || h.award_type_id !== awardTypeId) continue;
    const granted = parseDate(h.granted_at);
    const unit = cooldown.unit;
    const value = cooldown.value ?? 1;
    if (unit === 'months' && monthDiff(granted, eventDate) < value) return true;
    if (unit === 'days') {
      const ms = eventDate.getTime() - granted.getTime();
      if (ms < value * 86_400_000) return true;
    }
    if (unit === 'year' && eventYear(granted) === eventYear(eventDate)) return true;
    if (unit === 'season') {
      // 시즌 경계 없이 event_date 기준 같은 해로 단순화 (DB와 동일)
      if (eventYear(granted) === eventYear(eventDate)) return true;
    }
  }
  return false;
}

function yearGrantCount(
  userId: string,
  eventDate: Date,
  history: AwardHistoryEntry[],
  extraInEvent: number,
): number {
  const y = eventYear(eventDate);
  let n = extraInEvent;
  for (const h of history) {
    if (h.user_id !== userId) continue;
    if (eventYear(parseDate(h.granted_at)) === y) n += 1;
  }
  return n;
}

type EventAwardState = {
  perUserCount: Map<string, number>;
  groupsPerUser: Map<string, Set<string>>;
};

function checkDedupe(
  userId: string,
  award: AwardTypeInput,
  eventDate: Date,
  history: AwardHistoryEntry[],
  state: EventAwardState,
): SkipReasonCode | null {
  const d = award.dedupe ?? {};
  const maxEv = d.max_per_event;
  if (maxEv != null && maxEv > 0) {
    const c = state.perUserCount.get(userId) ?? 0;
    if (c >= maxEv) return 'max_per_event';
  }
  if (d.group_once_per_event && award.group_key) {
    const groups = state.groupsPerUser.get(userId);
    if (groups?.has(award.group_key)) return 'group_once_per_event';
  }
  if (d.same_award_cooldown) {
    if (isCoolingDown(award.id, userId, eventDate, history, d.same_award_cooldown)) {
      return 'same_award_cooldown';
    }
  }
  if (d.max_per_year != null && d.max_per_year > 0) {
    const inEvent = state.perUserCount.get(userId) ?? 0;
    const total = yearGrantCount(userId, eventDate, history, inEvent);
    if (total >= d.max_per_year) return 'max_per_year';
  }
  return null;
}

function rankCandidates(
  award: AwardTypeInput,
  gross: StandingLine[],
  net: StandingLine[],
): StandingLine[] {
  const metric = award.criteria.metric ?? 'net';
  const targetRank = award.criteria.rank ?? 1;
  const ordered = [...(metric === 'gross' ? gross : net)].sort((a, b) => a.rank - b.rank);
  const at = ordered.find((r) => r.rank === targetRank);
  if (!at) return ordered.filter((r) => r.rank >= targetRank);
  const tail = ordered.filter((r) => r.rank > targetRank);
  return [at, ...tail];
}

function statCandidates(award: AwardTypeInput, stats?: Record<string, StatLine[]>): string[] {
  const key = award.criteria.stat;
  if (!key || !stats?.[key]?.length) return [];
  const order = award.criteria.order ?? 'desc';
  const sorted = [...stats[key]!].sort((a, b) =>
    order === 'desc' ? b.value - a.value || a.user_id.localeCompare(b.user_id) : a.value - b.value || a.user_id.localeCompare(b.user_id),
  );
  return sorted.map((s) => s.user_id);
}

function recordAward(state: EventAwardState, userId: string, groupKey: string | null | undefined) {
  state.perUserCount.set(userId, (state.perUserCount.get(userId) ?? 0) + 1);
  if (groupKey) {
    let set = state.groupsPerUser.get(userId);
    if (!set) {
      set = new Set();
      state.groupsPerUser.set(userId, set);
    }
    set.add(groupKey);
  }
}

function manualMap(manual?: ManualAwardPick[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const x of manual ?? []) m.set(x.award_type_id, x.user_id);
  return m;
}

/** 우선순위 오름차순으로 배정, 중복 방지 시 다음 후보 승계 */
export function assignAwards(input: AssignAwardsInput): AssignAwardsResult {
  const eventDate = parseDate(input.event_date);
  const types = [...input.award_types]
    .filter((t) => t.active !== false)
    .sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id));
  const manuals = manualMap(input.manual);
  const state: EventAwardState = { perUserCount: new Map(), groupsPerUser: new Map() };
  const assignments: AwardAssignment[] = [];

  for (const award of types) {
    const skipped: SkippedCandidate[] = [];
    const warnings: string[] = [];
    let userId: string | null = null;
    let basis: Record<string, unknown> = {};

    if (award.method === 'manual') {
      const pick = manuals.get(award.id);
      if (!pick) {
        assignments.push({ award_type_id: award.id, user_id: null, basis: { method: 'manual' }, skipped, warnings });
        continue;
      }
      const reason = checkDedupe(pick, award, eventDate, input.history, state);
      if (reason) {
        warnings.push(`dedupe_${reason}`);
        skipped.push({ user_id: pick, reason });
      }
      userId = pick;
      basis = { method: 'manual', designated_user_id: pick };
      if (userId) recordAward(state, userId, award.group_key);
      assignments.push({ award_type_id: award.id, user_id: userId, basis, skipped, warnings });
      continue;
    }

    const candidates =
      award.method === 'rank'
        ? rankCandidates(award, input.gross_standings, input.net_standings).map((c) => c.user_id)
        : statCandidates(award, input.stats);

    let passedFrom: string | undefined;
    for (const cand of candidates) {
      const reason = checkDedupe(cand, award, eventDate, input.history, state);
      if (reason) {
        skipped.push({
          user_id: cand,
          reason,
          detail:
            reason === 'same_award_cooldown' ? 'recent_grant' : undefined,
        });
        if (!passedFrom) passedFrom = cand;
        continue;
      }
      userId = cand;
      break;
    }

    if (userId) {
      basis =
        award.method === 'rank'
          ? {
              method: 'rank',
              metric: award.criteria.metric ?? 'net',
              rank: award.criteria.rank ?? 1,
              passed_from: passedFrom,
              skip_reasons: skipped,
            }
          : {
              method: 'stat',
              stat: award.criteria.stat,
              passed_from: passedFrom,
              skip_reasons: skipped,
            };
      recordAward(state, userId, award.group_key);
    } else {
      basis = {
        method: award.method,
        empty: true,
        skip_reasons: skipped,
      };
    }

    assignments.push({ award_type_id: award.id, user_id: userId, basis, skipped, warnings });
  }

  return { assignments };
}

/** 08 §3.6-2 표준 시상 항목 (테스트용) */
export function standardTestAwardTypes(dedupePartial?: Partial<AwardDedupe>): AwardTypeInput[] {
  const d = dedupePartial ?? {};
  const baseDedupe = { ...d };
  return [
    {
      id: 'medalist',
      name: '메달리스트',
      method: 'rank',
      criteria: { metric: 'gross', rank: 1 },
      priority: 10,
      dedupe: { ...baseDedupe },
    },
    {
      id: 'net1',
      name: '네트 1위',
      method: 'rank',
      criteria: { metric: 'net', rank: 1 },
      priority: 20,
      group_key: '순위상',
      dedupe: { ...baseDedupe },
    },
    {
      id: 'net2',
      name: '네트 2위',
      method: 'rank',
      criteria: { metric: 'net', rank: 2 },
      priority: 21,
      group_key: '순위상',
      dedupe: { ...baseDedupe },
    },
    {
      id: 'net3',
      name: '네트 3위',
      method: 'rank',
      criteria: { metric: 'net', rank: 3 },
      priority: 22,
      group_key: '순위상',
      dedupe: { ...baseDedupe },
    },
  ];
}

export const STANDARD_NET_STANDINGS: StandingLine[] = [
  { user_id: 'A', rank: 1 },
  { user_id: 'B', rank: 2 },
  { user_id: 'C', rank: 3 },
  { user_id: 'D', rank: 4 },
];

export const STANDARD_GROSS_STANDINGS: StandingLine[] = [{ user_id: 'A', rank: 1 }];
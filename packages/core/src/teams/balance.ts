/** 자동 편짜기·조편성 (docs/03_ARCHITECTURE §6.1). 순수 함수 — 외부 의존 없음. */

export type BalancePlayer = {
  id: string;
  /** 실제 레이팅. provisional이면 clubAverage로 대체 */
  rating: number;
  /** 경기 수 부족(배치 중) */
  provisional?: boolean;
};

export type TeamConstraint =
  | { type: 'same'; players: [string, string] }
  | { type: 'diff'; players: [string, string] }
  | { type: 'fix_team'; playerId: string; teamIndex: number }
  | { type: 'captain'; playerId: string };

/** 함께 묶기: members 전원이 같은 조 (findConstraintConflicts용 pair 확장) */
export type TogetherConstraint = { type: 'together'; members: string[] };

export type TeamConstraintInput = TeamConstraint | TogetherConstraint;

/** 다인원 together → 인접 same 쌍으로 펼침 */
export function expandTeamConstraints(input: TeamConstraintInput[]): TeamConstraint[] {
  const out: TeamConstraint[] = [];
  for (const c of input) {
    if (c.type === 'together') {
      const members = c.members.filter((id, i, arr) => arr.indexOf(id) === i);
      for (let i = 0; i < members.length - 1; i++) {
        const a = members[i]!;
        const b = members[i + 1]!;
        out.push({ type: 'same', players: [a, b] });
      }
    } else {
      out.push(c);
    }
  }
  return out;
}

export type RecentPair = { a: string; b: string; count: number };

export type BalanceInput = {
  players: BalancePlayer[];
  teamCount: number;
  seed: number;
  constraints?: TeamConstraintInput[];
  /** 최근 같은 팀이었던 쌍 (패널티) */
  recentPairs?: RecentPair[];
  /** 배치 중 선수에 쓸 클럽 평균 (기본: 비배치 선수 평균) */
  clubAverage?: number;
  /** 조당 최대 인원 (골프). 미지정 시 균등 분배만 */
  maxTeamSize?: number;
  w1?: number;
  w2?: number;
  maxSwaps?: number;
};

export type BalancedTeam = {
  index: number;
  playerIds: string[];
  average: number;
  sum: number;
};

export type BalanceResult = {
  teams: BalancedTeam[];
  spread: number;
  cost: number;
  recentPairHits: number;
  constraintViolations: number;
  /** team index → 조장 player id (captain 제약이 있을 때) */
  captainsByTeam: Record<number, string>;
};

export class ConstraintConflictError extends Error {
  readonly code = 'CONSTRAINT_CONFLICT' as const;
  readonly conflicts: TeamConstraint[];

  constructor(conflicts: TeamConstraint[], message = 'CONSTRAINT_CONFLICT') {
    super(message);
    this.name = 'ConstraintConflictError';
    this.conflicts = conflicts;
  }
}

/** 결정적 PRNG (mulberry32) */
export function createRng(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function mean(xs: number[]): number {
  if (xs.length === 0) return 0;
  return xs.reduce((s, x) => s + x, 0) / xs.length;
}

function stddev(xs: number[]): number {
  if (xs.length <= 1) return 0;
  const m = mean(xs);
  const v = xs.reduce((s, x) => s + (x - m) ** 2, 0) / xs.length;
  return Math.sqrt(v);
}

function effectiveRating(
  p: BalancePlayer,
  clubAverage: number,
): number {
  return p.provisional ? clubAverage : p.rating;
}

/** 모순·인원 초과 고정 조건 검사 */
export function findConstraintConflicts(
  players: BalancePlayer[],
  constraints: TeamConstraint[],
  maxTeamSize?: number,
): TeamConstraint[] {
  const ids = new Set(players.map((p) => p.id));
  const conflicts: TeamConstraint[] = [];
  const samePairs = new Map<string, TeamConstraint>();
  const diffPairs = new Map<string, TeamConstraint>();

  for (const c of constraints) {
    if (c.type === 'same' || c.type === 'diff') {
      const [a, b] = c.players;
      if (!ids.has(a) || !ids.has(b) || a === b) {
        conflicts.push(c);
        continue;
      }
      const key = pairKey(a, b);
      if (c.type === 'same') samePairs.set(key, c);
      else diffPairs.set(key, c);
    }
    if (c.type === 'fix_team') {
      if (!ids.has(c.playerId) || c.teamIndex < 0) conflicts.push(c);
    }
    if (c.type === 'captain' && !ids.has(c.playerId)) conflicts.push(c);
  }

  for (const [key, same] of samePairs) {
    const diff = diffPairs.get(key);
    if (diff) {
      conflicts.push(same, diff);
    }
  }

  // same 체인으로 묶인 그룹 크기 > maxTeamSize
  if (maxTeamSize != null) {
    const parent = new Map<string, string>();
    const find = (x: string): string => {
      const p = parent.get(x) ?? x;
      if (p !== x) {
        const r = find(p);
        parent.set(x, r);
        return r;
      }
      return p;
    };
    const union = (a: string, b: string) => {
      const ra = find(a);
      const rb = find(b);
      if (ra !== rb) parent.set(ra, rb);
    };
    for (const p of players) parent.set(p.id, p.id);
    for (const c of constraints) {
      if (c.type === 'same') union(c.players[0], c.players[1]);
    }
    const sizes = new Map<string, number>();
    for (const p of players) {
      const r = find(p.id);
      sizes.set(r, (sizes.get(r) ?? 0) + 1);
    }
    for (const c of constraints) {
      if (c.type === 'same') {
        const size = sizes.get(find(c.players[0])) ?? 0;
        if (size > maxTeamSize) conflicts.push(c);
      }
    }
  }

  return conflicts;
}

function teamSizes(n: number, k: number, maxTeamSize?: number): number[] {
  if (k < 1) throw new Error('teamCount must be >= 1');
  if (maxTeamSize != null) {
    const minTeams = Math.ceil(n / maxTeamSize);
    if (k < minTeams) {
      throw new ConstraintConflictError([], 'CONSTRAINT_CONFLICT');
    }
  }
  const base = Math.floor(n / k);
  const rem = n % k;
  const sizes = Array.from({ length: k }, (_, i) => base + (i < rem ? 1 : 0));
  if (maxTeamSize != null && sizes.some((s) => s > maxTeamSize)) {
    throw new ConstraintConflictError([], 'CONSTRAINT_CONFLICT');
  }
  return sizes;
}

type InternalPlayer = { id: string; rating: number };

function assignmentCost(
  teams: string[][],
  ratingById: Map<string, number>,
  recent: Map<string, number>,
  constraints: TeamConstraint[],
  w1: number,
  w2: number,
): { cost: number; spread: number; recentHits: number; violations: number } {
  const avgs = teams.map((ids) => mean(ids.map((id) => ratingById.get(id) ?? 0)));
  const spread = Math.max(...avgs) - Math.min(...avgs);
  const sd = stddev(avgs);

  let recentHits = 0;
  for (const ids of teams) {
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        recentHits += recent.get(pairKey(ids[i]!, ids[j]!)) ?? 0;
      }
    }
  }

  let violations = 0;
  const teamOf = new Map<string, number>();
  teams.forEach((ids, ti) => {
    for (const id of ids) teamOf.set(id, ti);
  });
  for (const c of constraints) {
    if (c.type === 'same') {
      const [a, b] = c.players;
      if (teamOf.get(a) !== teamOf.get(b)) violations += 1;
    } else if (c.type === 'diff') {
      const [a, b] = c.players;
      if (teamOf.get(a) === teamOf.get(b)) violations += 1;
    } else if (c.type === 'fix_team') {
      if (teamOf.get(c.playerId) !== c.teamIndex) violations += 1;
    }
  }

  const cost = sd * w1 + recentHits * w2 + violations * 1e9;
  return { cost, spread, recentHits, violations };
}

function snakeSeed(
  sorted: InternalPlayer[],
  teamCount: number,
  sizes: number[],
  constraints: TeamConstraint[],
  rng: () => number,
): string[][] {
  const teams: string[][] = Array.from({ length: teamCount }, () => []);
  const remaining = [...sorted];
  const teamOf = new Map<string, number>();

  const sameGroups = new Map<string, Set<string>>();
  const findGroup = (id: string): Set<string> => {
    for (const g of sameGroups.values()) {
      if (g.has(id)) return g;
    }
    const g = new Set([id]);
    sameGroups.set(id, g);
    return g;
  };
  for (const c of constraints) {
    if (c.type === 'same') {
      const ga = findGroup(c.players[0]);
      const gb = findGroup(c.players[1]);
      if (ga !== gb) {
        for (const x of gb) {
          ga.add(x);
          sameGroups.set(x, ga);
        }
      }
    }
  }

  // form_team 먼저
  for (const c of constraints) {
    if (c.type === 'fix_team') {
      const g = [...findGroup(c.playerId)];
      for (const id of g) {
        if (teamOf.has(id)) continue;
        teams[c.teamIndex]!.push(id);
        teamOf.set(id, c.teamIndex);
        const idx = remaining.findIndex((p) => p.id === id);
        if (idx >= 0) remaining.splice(idx, 1);
      }
    }
  }

  let pickIndex = 0;
  while (remaining.length > 0) {
    const round = Math.floor(pickIndex / teamCount);
    const posInRound = pickIndex % teamCount;
    const ti =
      round % 2 === 0 ? posInRound : teamCount - 1 - posInRound;

    // 용량 찬 팀은 스킵
    let target = ti;
    let tries = 0;
    while (teams[target]!.length >= sizes[target]! && tries < teamCount) {
      target = (target + 1) % teamCount;
      tries += 1;
    }

    const head = remaining[0]!;
    const group = [...findGroup(head.id)].filter((id) => !teamOf.has(id));
    // 그룹이 들어갈 자리 찾기
    let place = target;
    let found = false;
    for (let t = 0; t < teamCount; t++) {
      const cand = (target + t) % teamCount;
      if (teams[cand]!.length + group.length <= sizes[cand]!) {
        // diff 제약 위반 최소화
        const wouldViolate = constraints.some((c) => {
          if (c.type !== 'diff') return false;
          const [a, b] = c.players;
          for (const id of group) {
            if (id === a && teamOf.get(b) === cand) return true;
            if (id === b && teamOf.get(a) === cand) return true;
          }
          return false;
        });
        if (!wouldViolate || t === teamCount - 1) {
          place = cand;
          found = true;
          if (!wouldViolate) break;
        }
      }
    }
    if (!found) {
      // 강제 배치
      place = sizes
        .map((s, i) => ({ i, room: s - teams[i]!.length }))
        .sort((a, b) => b.room - a.room)[0]!.i;
    }

    // 타이브레이크용 약간의 셔플: 같은 레이팅대에서 rng
    if (remaining.length > 1 && Math.abs(remaining[0]!.rating - remaining[1]!.rating) < 1e-9) {
      if (rng() < 0.5) {
        const tmp = remaining[0]!;
        remaining[0] = remaining[1]!;
        remaining[1] = tmp;
      }
    }

    const placeGroup = [...findGroup(remaining[0]!.id)].filter((id) => !teamOf.has(id));
    for (const id of placeGroup) {
      teams[place]!.push(id);
      teamOf.set(id, place);
      const idx = remaining.findIndex((p) => p.id === id);
      if (idx >= 0) remaining.splice(idx, 1);
    }
    pickIndex += 1;
  }

  return teams;
}

function localSearch(
  teams: string[][],
  ratingById: Map<string, number>,
  recent: Map<string, number>,
  constraints: TeamConstraint[],
  w1: number,
  w2: number,
  maxSwaps: number,
  rng: () => number,
): string[][] {
  const current = teams.map((t) => [...t]);
  let best = assignmentCost(current, ratingById, recent, constraints, w1, w2);
  let stagnant = 0;

  for (let iter = 0; iter < maxSwaps && stagnant < 80; iter++) {
    const t1 = Math.floor(rng() * current.length);
    let t2 = Math.floor(rng() * current.length);
    if (t1 === t2) t2 = (t2 + 1) % current.length;
    if (current[t1]!.length === 0 || current[t2]!.length === 0) {
      stagnant += 1;
      continue;
    }
    const i1 = Math.floor(rng() * current[t1]!.length);
    const i2 = Math.floor(rng() * current[t2]!.length);
    const a = current[t1]![i1]!;
    const b = current[t2]![i2]!;
    current[t1]![i1] = b;
    current[t2]![i2] = a;
    const next = assignmentCost(current, ratingById, recent, constraints, w1, w2);
    if (next.cost < best.cost - 1e-12) {
      best = next;
      stagnant = 0;
    } else {
      // revert
      current[t1]![i1] = a;
      current[t2]![i2] = b;
      stagnant += 1;
    }
  }
  return current;
}

/**
 * 자동 편짜기. 같은 입력+시드 → 같은 결과.
 * 모순 조건이면 ConstraintConflictError (code CONSTRAINT_CONFLICT).
 */
export function balanceTeams(input: BalanceInput): BalanceResult {
  const {
    players,
    teamCount,
    seed,
    constraints = [],
    recentPairs = [],
    maxTeamSize,
    w1 = 1,
    w2 = 12,
    maxSwaps = 500,
  } = input;

  if (teamCount < 2 || teamCount > 12) {
    throw new Error('teamCount는 2~12이어야 해요');
  }
  if (players.length < teamCount) {
    throw new Error('선수 수가 팀 수보다 적어요');
  }

  const expanded = expandTeamConstraints(constraints);
  const conflicts = findConstraintConflicts(players, expanded, maxTeamSize);
  if (conflicts.length > 0) {
    throw new ConstraintConflictError(conflicts);
  }

  const nonProv = players.filter((p) => !p.provisional);
  const clubAverage =
    input.clubAverage ??
    (nonProv.length > 0 ? mean(nonProv.map((p) => p.rating)) : mean(players.map((p) => p.rating)));

  const internals: InternalPlayer[] = players.map((p) => ({
    id: p.id,
    rating: effectiveRating(p, clubAverage),
  }));
  const ratingById = new Map(internals.map((p) => [p.id, p.rating]));

  const recent = new Map<string, number>();
  for (const rp of recentPairs) {
    recent.set(pairKey(rp.a, rp.b), rp.count);
  }

  const rng = createRng(seed);
  const sizes = teamSizes(players.length, teamCount, maxTeamSize);

  // 레이팅 내림차순, 동점이면 id (결정적) — 시드 타이브레이크는 snake에서
  const sorted = [...internals].sort((a, b) => {
    if (b.rating !== a.rating) return b.rating - a.rating;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });

  let teams = snakeSeed(sorted, teamCount, sizes, expanded, rng);
  teams = localSearch(teams, ratingById, recent, expanded, w1, w2, maxSwaps, rng);

  const scored = assignmentCost(teams, ratingById, recent, expanded, w1, w2);
  const captainsByTeam: Record<number, string> = {};
  for (const c of expanded) {
    if (c.type !== 'captain') continue;
    for (let ti = 0; ti < teams.length; ti++) {
      if (teams[ti]!.includes(c.playerId)) {
        captainsByTeam[ti] = c.playerId;
        break;
      }
    }
  }
  const resultTeams: BalancedTeam[] = teams.map((playerIds, index) => {
    const sum = playerIds.reduce((s, id) => s + (ratingById.get(id) ?? 0), 0);
    return {
      index,
      playerIds,
      sum,
      average: playerIds.length ? sum / playerIds.length : 0,
    };
  });

  return {
    teams: resultTeams,
    spread: scored.spread,
    cost: scored.cost,
    recentPairHits: scored.recentHits,
    constraintViolations: scored.violations,
    captainsByTeam,
  };
}

/** 자동 편짜기·조편성 (docs/03_ARCHITECTURE §6.1). 순수 함수 — 외부 의존 없음. */

/** 성별. other·미입력은 조편성에서 중립 */
export type PlayerGender = 'male' | 'female' | 'other';

export type BalancePlayer = {
  id: string;
  /** 실제 레이팅. provisional이면 clubAverage로 대체 */
  rating: number;
  /** 경기 수 부족(배치 중) */
  provisional?: boolean;
  /** 성별. 없거나 other면 중립(미입력과 동일 취급) */
  gender?: PlayerGender | null;
};

export type TeamConstraint =
  | { type: 'same'; players: [string, string] }
  | { type: 'diff'; players: [string, string] }
  | { type: 'fix_team'; playerId: string; teamIndex: number }
  | { type: 'captain'; playerId: string };

/** 함께 묶기: members 전원이 같은 조 (findConstraintConflicts용 pair 확장) */
export type TogetherConstraint = { type: 'together'; members: string[] };

/** 골프 성별 구성 소프트 목표 (하드 고정 조건이 우선). FR-B17 확장 T-055y */
export type GenderMixConstraint = { type: 'gender_mix'; mode: 'same' | 'mixed' };

export type TeamConstraintInput = TeamConstraint | TogetherConstraint | GenderMixConstraint;

export type GenderMixMode = 'same' | 'mixed';

export type TeamGenderSummary = { male: number; female: number; unknown: number };

/** 다인원 together → 인접 same 쌍으로 펼침. gender_mix는 하드 제약에서 제외 */
export function expandTeamConstraints(input: TeamConstraintInput[]): TeamConstraint[] {
  const out: TeamConstraint[] = [];
  for (const c of input) {
    if (c.type === 'gender_mix') continue;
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

/** constraints 배열에서 성별 구성 모드 1개만 꺼낸다(마지막 값 우선) */
export function extractGenderMixMode(input: TeamConstraintInput[] | undefined): GenderMixMode | null {
  if (!input) return null;
  let mode: GenderMixMode | null = null;
  for (const c of input) {
    if (c.type === 'gender_mix') mode = c.mode;
  }
  return mode;
}

/** 조별 남·여·미입력 수. other는 unknown */
export function summarizeTeamGenders(
  playerIds: string[],
  genderById: Map<string, PlayerGender | null | undefined>,
): TeamGenderSummary {
  let male = 0;
  let female = 0;
  let unknown = 0;
  for (const id of playerIds) {
    const g = genderById.get(id);
    if (g === 'male') male += 1;
    else if (g === 'female') female += 1;
    else unknown += 1;
  }
  return { male, female, unknown };
}

export function countUnknownGenders(
  players: BalancePlayer[],
): number {
  return players.filter((p) => p.gender !== 'male' && p.gender !== 'female').length;
}

/** 성별 구성 소프트 비용 (하드 위반 1e9보다 훨씬 작음) */
export function genderMixSoftCost(
  teams: string[][],
  genderById: Map<string, PlayerGender | null | undefined>,
  mode: GenderMixMode,
): number {
  const summaries = teams.map((ids) => summarizeTeamGenders(ids, genderById));
  const totalMale = summaries.reduce((s, g) => s + g.male, 0);
  const totalFemale = summaries.reduce((s, g) => s + g.female, 0);

  if (mode === 'same') {
    // 동성 우선: 혼성 조 수 최소화 (남는 인원만 섞는 것이 목표)
    let mixed = 0;
    for (const g of summaries) {
      if (g.male > 0 && g.female > 0) mixed += 1;
    }
    return mixed * 100;
  }

  // 혼성 우선: ① 여성 고른 분산 ② 가능하면 조마다 남녀 ③ (여유 있을 때) 단독 여성 최소화·2명 묶기
  let cost = 0;
  const femaleCounts = summaries.map((g) => g.female);
  const meanF =
    femaleCounts.length === 0
      ? 0
      : femaleCounts.reduce((s, n) => s + n, 0) / femaleCounts.length;
  const variance =
    femaleCounts.length === 0
      ? 0
      : femaleCounts.reduce((s, n) => s + (n - meanF) ** 2, 0) / femaleCounts.length;
  cost += variance * 100;

  if (totalFemale > 0 && totalMale > 0) {
    for (const g of summaries) {
      if (g.female === 0 && g.male > 0) cost += 50;
      if (g.male === 0 && g.female > 0) cost += 30;
      if (g.female >= 3) cost += 15 * (g.female - 2);
    }
    // 조당 이상적으로 1.5명 이상일 때만 단독 여성·2명 묶기 페널티 (3명/3조처럼 단독이 불가피한 경우는 제외)
    if (meanF >= 1.5) {
      for (const g of summaries) {
        if (g.female === 1) cost += 40;
      }
    }
  }
  return cost;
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
  /** 성별 구성 소프트 가중치 (기본 1) */
  w3?: number;
  maxSwaps?: number;
};

export type BalancedTeam = {
  index: number;
  playerIds: string[];
  average: number;
  sum: number;
  /** 조별 성별 구성 요약 (남·여·미입력) */
  gender?: TeamGenderSummary;
};

export type BalanceResult = {
  teams: BalancedTeam[];
  spread: number;
  cost: number;
  recentPairHits: number;
  constraintViolations: number;
  /** team index → 조장 player id (captain 제약이 있을 때) */
  captainsByTeam: Record<number, string>;
  /** 성별 미입력(·other) 인원 수 — 화면 안내용 */
  unknownGenderCount: number;
  /** 적용된 성별 구성 모드 (없으면 null) */
  genderMixMode: GenderMixMode | null;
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
  genderById?: Map<string, PlayerGender | null | undefined>,
  genderMix?: GenderMixMode | null,
  w3 = 1,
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

  const genderCost =
    genderMix && genderById
      ? genderMixSoftCost(teams, genderById, genderMix) * w3
      : 0;

  // 하드 위반(1e9) ≫ 성별 소프트 ≫ 핸디 균형·최근 쌍
  const cost = sd * w1 + recentHits * w2 + genderCost + violations * 1e9;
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

/**
 * 성별 구성 시드: 하드 고정(form_team·same 묶음)을 먼저 두고
 * 동성 우선은 남·여를 조 단위로 채운 뒤 나머지만 섞고,
 * 혼성 우선은 여성을 조마다 돌려 담는다.
 */
function genderAwareSeed(
  sorted: InternalPlayer[],
  teamCount: number,
  sizes: number[],
  constraints: TeamConstraint[],
  genderById: Map<string, PlayerGender | null | undefined>,
  mode: GenderMixMode,
  rng: () => number,
): string[][] {
  const teams: string[][] = Array.from({ length: teamCount }, () => []);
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

  const placeGroup = (ids: string[], ti: number) => {
    for (const id of ids) {
      if (teamOf.has(id)) continue;
      teams[ti]!.push(id);
      teamOf.set(id, ti);
    }
  };

  for (const c of constraints) {
    if (c.type === 'form_team') {
      const g = [...findGroup(c.playerId)].filter((id) => !teamOf.has(id));
      placeGroup(g, c.teamIndex);
    }
  }

  const remainingUnits: string[][] = [];
  const seen = new Set<string>();
  for (const p of sorted) {
    if (teamOf.has(p.id) || seen.has(p.id)) continue;
    const g = [...findGroup(p.id)].filter((id) => !teamOf.has(id));
    for (const id of g) seen.add(id);
    remainingUnits.push(g);
  }

  const unitGender = (ids: string[]): 'male' | 'female' | 'mixed' | 'neutral' => {
    let male = 0;
    let female = 0;
    for (const id of ids) {
      const g = genderById.get(id);
      if (g === 'male') male += 1;
      else if (g === 'female') female += 1;
    }
    if (male > 0 && female > 0) return 'mixed';
    if (male > 0) return 'male';
    if (female > 0) return 'female';
    return 'neutral';
  };

  const room = (ti: number) => sizes[ti]! - teams[ti]!.length;
  const canPlace = (ti: number, n: number) => room(ti) >= n;

  const wouldViolateDiff = (ids: string[], ti: number): boolean =>
    constraints.some((c) => {
      if (c.type !== 'diff') return false;
      const [a, b] = c.players;
      for (const id of ids) {
        if (id === a && teamOf.get(b) === ti) return true;
        if (id === b && teamOf.get(a) === ti) return true;
      }
      return false;
    });

  const pickTeam = (
    ids: string[],
    prefer: (ti: number) => number,
  ): number | null => {
    const cands: { ti: number; score: number }[] = [];
    for (let ti = 0; ti < teamCount; ti++) {
      if (!canPlace(ti, ids.length)) continue;
      if (wouldViolateDiff(ids, ti)) continue;
      cands.push({ ti, score: prefer(ti) });
    }
    if (cands.length === 0) return null;
    cands.sort((a, b) => a.score - b.score || a.ti - b.ti);
    // 동점 시 시드 결정적 섞기
    let end = 1;
    while (end < cands.length && cands[end]!.score === cands[0]!.score) end += 1;
    if (end > 1 && rng() < 0.5) {
      const j = Math.floor(rng() * end);
      return cands[j]!.ti;
    }
    return cands[0]!.ti;
  };

  if (mode === 'same') {
    const males = remainingUnits.filter((u) => unitGender(u) === 'male');
    const females = remainingUnits.filter((u) => unitGender(u) === 'female');
    const mixed = remainingUnits.filter((u) => unitGender(u) === 'mixed');
    const neutrals = remainingUnits.filter((u) => unitGender(u) === 'neutral');

    // 동성 묶음을 빈 조·같은 성별 조에 우선 채움
    const pack = (units: string[][], want: 'male' | 'female') => {
      for (const ids of units) {
        const ti = pickTeam(ids, (t) => {
          const g = summarizeTeamGenders(teams[t]!, genderById);
          const other = want === 'male' ? g.female : g.male;
          const same = want === 'male' ? g.male : g.female;
          // 이성 있는 조는 피하고, 동성만 있는 조·빈 조 우선, 거의 찬 조부터
          return other * 1000 - same * 10 - room(t);
        });
        if (ti != null) placeGroup(ids, ti);
        else {
          const fallback = pickTeam(ids, (t) => -room(t)) ?? 0;
          placeGroup(ids, fallback);
        }
      }
    };
    pack(males, 'male');
    pack(females, 'female');
    for (const ids of [...mixed, ...neutrals]) {
      const ti =
        pickTeam(ids, (t) => {
          const g = summarizeTeamGenders(teams[t]!, genderById);
          // 이미 혼성이면 거기에, 아니면 빈 자리 많은 곳
          const mixedAlready = g.male > 0 && g.female > 0 ? 0 : 50;
          return mixedAlready - room(t);
        }) ?? 0;
      placeGroup(ids, ti);
    }
  } else {
    // 혼성: 여성 단위를 조마다 돌려 담고, 남·중립을 채움
    const females = remainingUnits.filter((u) => unitGender(u) === 'female');
    const others = remainingUnits.filter((u) => unitGender(u) !== 'female');
    for (const ids of females) {
      const ti =
        pickTeam(ids, (t) => {
          const g = summarizeTeamGenders(teams[t]!, genderById);
          // 여성 적은 조 우선(고른 분산). 이미 1명 있는 조에 2명 묶기는 여유 인원일 때만 동점으로 둠
          const pairTie = g.female === 1 ? -0.5 : 0;
          return g.female * 10 + pairTie;
        }) ?? 0;
      placeGroup(ids, ti);
    }
    for (const ids of others) {
      const ti =
        pickTeam(ids, (t) => {
          const g = summarizeTeamGenders(teams[t]!, genderById);
          // 여성만 있는 조에 남성을 넣어 혼성 완성, 그다음 빈 자리
          const needMale = g.female > 0 && g.male === 0 ? -20 : 0;
          return needMale + g.male - room(t);
        }) ?? 0;
      placeGroup(ids, ti);
    }
  }

  // 혹시 남은 인원(자리 부족으로 못 넣은 경우) — snake 폴백
  for (const p of sorted) {
    if (teamOf.has(p.id)) continue;
    const g = [...findGroup(p.id)].filter((id) => !teamOf.has(id));
    let place = 0;
    for (let t = 0; t < teamCount; t++) {
      if (canPlace(t, g.length)) {
        place = t;
        break;
      }
    }
    placeGroup(g, place);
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
  genderById?: Map<string, PlayerGender | null | undefined>,
  genderMix?: GenderMixMode | null,
  w3 = 1,
): string[][] {
  const current = teams.map((t) => [...t]);
  let best = assignmentCost(
    current,
    ratingById,
    recent,
    constraints,
    w1,
    w2,
    genderById,
    genderMix,
    w3,
  );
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
    const next = assignmentCost(
      current,
      ratingById,
      recent,
      constraints,
      w1,
      w2,
      genderById,
      genderMix,
      w3,
    );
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
    w3 = 1,
    maxSwaps = 500,
  } = input;

  if (teamCount < 2 || teamCount > 12) {
    throw new Error('teamCount는 2~12이어야 해요');
  }
  if (players.length < teamCount) {
    throw new Error('선수 수가 팀 수보다 적어요');
  }

  const genderMixMode = extractGenderMixMode(constraints);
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
  const genderById = new Map(players.map((p) => [p.id, p.gender]));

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

  // 성별 목표가 있으면 성별 시드로 시작한 뒤, 탐색을 더 돌려 핸디와 함께 맞춘다
  const swaps = genderMixMode ? Math.max(maxSwaps, 1200) : maxSwaps;

  let teams = genderMixMode
    ? genderAwareSeed(sorted, teamCount, sizes, expanded, genderById, genderMixMode, rng)
    : snakeSeed(sorted, teamCount, sizes, expanded, rng);
  teams = localSearch(
    teams,
    ratingById,
    recent,
    expanded,
    w1,
    w2,
    swaps,
    rng,
    genderById,
    genderMixMode,
    w3,
  );

  const scored = assignmentCost(
    teams,
    ratingById,
    recent,
    expanded,
    w1,
    w2,
    genderById,
    genderMixMode,
    w3,
  );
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
      gender: summarizeTeamGenders(playerIds, genderById),
    };
  });

  return {
    teams: resultTeams,
    spread: scored.spread,
    cost: scored.cost,
    recentPairHits: scored.recentHits,
    constraintViolations: scored.violations,
    captainsByTeam,
    unknownGenderCount: countUnknownGenders(players),
    genderMixMode,
  };
}

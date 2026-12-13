/**
 * 배드민턴 자동 매칭 (FR-I06 · T-131).
 * 큐(solo/pair/four) → 게임. 순수 함수 — 외부 의존 없음. 시드 고정.
 * Edge session-dispatch → apply_session_dispatch와 같은 결정 규칙(04_DATA_MODEL §6-3).
 */

// Edge _shared로 그대로 복사되므로 상대 import 없이 둔다 (groupHandicaps.ts와 동일).
/** 결정적 PRNG (mulberry32) — balance.ts createRng와 동일 구현 */
function createRng(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export type BmGameType = 'any' | 'md' | 'wd' | 'xd';
export type BmQueueMode = 'solo' | 'pair' | 'four';
export type BmGender = 'male' | 'female' | 'unknown';

export type BmPlayer = {
  id: string;
  /** bm_grades 배열 인덱스(호출측이 해석). 작을수록 상위 급수 */
  gradeIndex: number;
  rating: number;
  gender: BmGender;
  gamesPlayed: number;
  /** 쉬기 없이 연속으로 뛴 게임 수 */
  consecutiveGames: number;
  /** 줄 선 시각(epoch ms). 대기 우선순위 */
  queuedAtMs: number;
};

export type BmQueueEntry = {
  id: string;
  mode: BmQueueMode;
  /** solo 1 · pair 2 · four 4 */
  userIds: string[];
  gameType: BmGameType;
  createdAtMs: number;
};

/** FR-B26/B17 재사용: 함께(same)=같은 팀, 분리(diff)=다른 팀(+설정 시 상대 금지) */
export type BmConstraint =
  | { type: 'same'; players: [string, string] }
  | { type: 'diff'; players: [string, string] };

export type BmMatchRules = {
  maxGradeGap: number;
  maxConsecutive: number;
  /**
   * true면 분리(diff)는 같은 팀(짝)만 금지하고 상대는 허용.
   * false(기본)면 같은 게임의 상대도 금지(TC-CORE-BM-09).
   */
  allowDiffAsOpponents?: boolean;
};

export type BmPairCount = { a: string; b: string; count: number };

export type BmHistory = {
  /** 같은 날 짝(같은 팀)이었던 횟수 */
  partnerCounts?: BmPairCount[];
  /** 같은 날 상대였던 횟수 */
  opponentCounts?: BmPairCount[];
};

export type BmMatchedGame = {
  team1: [string, string];
  team2: [string, string];
  source: 'auto' | 'pair' | 'four';
  gameType: BmGameType;
  /** 소비한 큐 항목 id */
  queueEntryIds: string[];
};

export type BmDeferReasonCode =
  | 'grade_gap'
  | 'insufficient'
  | 'consecutive'
  | 'game_type'
  | 'constraint';

export type BmDeferReason = {
  code: BmDeferReasonCode;
  playerIds: string[];
};

export type BmMatchInput = {
  players: BmPlayer[];
  queue: BmQueueEntry[];
  rules: BmMatchRules;
  seed: number;
  constraints?: BmConstraint[];
  history?: BmHistory;
  /** 한 번에 만들 게임 수 상한(기본: 가능할 때까지) */
  maxGames?: number;
};

export type BmMatchResult = {
  games: BmMatchedGame[];
  remainingQueueIds: string[];
  deferred: BmDeferReason[];
};

/** bm_grades 순서로 급수 인덱스. 없으면 -1 */
export function gradeIndexOf(grades: readonly string[], grade: string): number {
  return grades.indexOf(grade);
}

function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function countMap(pairs: BmPairCount[] | undefined): Map<string, number> {
  const m = new Map<string, number>();
  if (!pairs) return m;
  for (const p of pairs) {
    const k = pairKey(p.a, p.b);
    m.set(k, (m.get(k) ?? 0) + p.count);
  }
  return m;
}

function resolveGameType(types: BmGameType[]): BmGameType | null {
  let specific: BmGameType | null = null;
  for (const t of types) {
    if (t === 'any') continue;
    if (specific == null) specific = t;
    else if (specific !== t) return null;
  }
  return specific ?? 'any';
}

function gradeGapOk(players: BmPlayer[], maxGap: number): boolean {
  if (players.length === 0) return true;
  let min = players[0]!.gradeIndex;
  let max = min;
  for (const p of players) {
    if (p.gradeIndex < min) min = p.gradeIndex;
    if (p.gradeIndex > max) max = p.gradeIndex;
  }
  return max - min <= maxGap;
}

function genderOk(players: BmPlayer[], gameType: BmGameType): boolean {
  if (gameType === 'any') return true;
  const males = players.filter((p) => p.gender === 'male').length;
  const females = players.filter((p) => p.gender === 'female').length;
  switch (gameType) {
    case 'md':
      return males === 4;
    case 'wd':
      return females === 4;
    case 'xd':
      return males === 2 && females === 2;
  }
}

function xdTeamsOk(
  team1: [string, string],
  team2: [string, string],
  byId: Map<string, BmPlayer>,
): boolean {
  const teamGender = (t: [string, string]): boolean => {
    const g0 = byId.get(t[0])?.gender;
    const g1 = byId.get(t[1])?.gender;
    return (
      (g0 === 'male' && g1 === 'female') || (g0 === 'female' && g1 === 'male')
    );
  };
  return teamGender(team1) && teamGender(team2);
}

type Partition = { team1: [string, string]; team2: [string, string] };

/** 4명 → 가능한 2:2 짝 3가지 (정규화: 팀 내·팀 간 정렬) */
export function partitionsOfFour(ids: [string, string, string, string]): Partition[] {
  const [a, b, c, d] = ids;
  const raw: Partition[] = [
    { team1: [a, b], team2: [c, d] },
    { team1: [a, c], team2: [b, d] },
    { team1: [a, d], team2: [b, c] },
  ];
  return raw.map(normalizePartition);
}

function normalizePartition(p: Partition): Partition {
  const normTeam = (t: [string, string]): [string, string] =>
    t[0] < t[1] ? [t[0], t[1]] : [t[1], t[0]];
  const t1 = normTeam(p.team1);
  const t2 = normTeam(p.team2);
  if (t1[0] < t2[0] || (t1[0] === t2[0] && t1[1] <= t2[1])) {
    return { team1: t1, team2: t2 };
  }
  return { team1: t2, team2: t1 };
}

function sameTeam(p: Partition, a: string, b: string): boolean {
  const in1 = p.team1.includes(a) && p.team1.includes(b);
  const in2 = p.team2.includes(a) && p.team2.includes(b);
  return in1 || in2;
}

function sameGame(ids: string[], a: string, b: string): boolean {
  return ids.includes(a) && ids.includes(b);
}

function constraintOk(
  part: Partition,
  fourIds: string[],
  constraints: BmConstraint[],
  allowDiffAsOpponents: boolean,
): boolean {
  for (const c of constraints) {
    const [x, y] = c.players;
    if (!sameGame(fourIds, x, y)) continue;
    if (c.type === 'same') {
      if (!sameTeam(part, x, y)) return false;
    } else if (sameTeam(part, x, y)) {
      return false;
    } else if (!allowDiffAsOpponents) {
      // 같은 게임에 있으면 상대 → 금지
      return false;
    }
  }
  return true;
}

type Scored = {
  part: Partition;
  cost: number;
};

function scorePartition(
  part: Partition,
  byId: Map<string, BmPlayer>,
  partners: Map<string, number>,
  opponents: Map<string, number>,
): Scored {
  const r = (id: string) => byId.get(id)?.rating ?? 0;
  const sum1 = r(part.team1[0]) + r(part.team1[1]);
  const sum2 = r(part.team2[0]) + r(part.team2[1]);
  const skillDiff = Math.abs(sum1 - sum2);

  let partnerHits = 0;
  partnerHits += partners.get(pairKey(part.team1[0], part.team1[1])) ?? 0;
  partnerHits += partners.get(pairKey(part.team2[0], part.team2[1])) ?? 0;

  let opponentHits = 0;
  for (const a of part.team1) {
    for (const b of part.team2) {
      opponentHits += opponents.get(pairKey(a, b)) ?? 0;
    }
  }

  // 실력 차 우선, 그다음 짝·상대 반복
  const cost = skillDiff * 1000 + partnerHits * 10 + opponentHits;
  return { part, cost };
}

function combinations<T>(arr: T[], k: number): T[][] {
  if (k === 0) return [[]];
  if (k > arr.length) return [];
  const out: T[][] = [];
  const rec = (start: number, picked: T[]) => {
    if (picked.length === k) {
      out.push([...picked]);
      return;
    }
    for (let i = start; i < arr.length; i++) {
      picked.push(arr[i]!);
      rec(i + 1, picked);
      picked.pop();
    }
  };
  rec(0, []);
  return out;
}

function sortPlayers(ps: BmPlayer[]): BmPlayer[] {
  return [...ps].sort((a, b) => {
    if (a.gamesPlayed !== b.gamesPlayed) return a.gamesPlayed - b.gamesPlayed;
    if (a.queuedAtMs !== b.queuedAtMs) return a.queuedAtMs - b.queuedAtMs;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

function bestPartition(
  four: BmPlayer[],
  gameType: BmGameType,
  maxGradeGap: number,
  byId: Map<string, BmPlayer>,
  constraints: BmConstraint[],
  allowDiffAsOpponents: boolean,
  partners: Map<string, number>,
  opponents: Map<string, number>,
  rng: () => number,
): Partition | null {
  if (!gradeGapOk(four, maxGradeGap)) return null;
  if (!genderOk(four, gameType)) return null;

  const sortedIds = [...four.map((p) => p.id)].sort() as [string, string, string, string];
  const parts = partitionsOfFour(sortedIds);
  const scored: Scored[] = [];
  for (const part of parts) {
    if (!constraintOk(part, sortedIds, constraints, allowDiffAsOpponents)) continue;
    if (gameType === 'xd' && !xdTeamsOk(part.team1, part.team2, byId)) continue;
    scored.push(scorePartition(part, byId, partners, opponents));
  }
  if (scored.length === 0) return null;
  scored.sort((a, b) => {
    if (a.cost !== b.cost) return a.cost - b.cost;
    const ka = `${a.part.team1.join(',')}|${a.part.team2.join(',')}`;
    const kb = `${b.part.team1.join(',')}|${b.part.team2.join(',')}`;
    return ka < kb ? -1 : ka > kb ? 1 : 0;
  });
  const bestCost = scored[0]!.cost;
  const ties = scored.filter((s) => s.cost === bestCost);
  const idx = Math.floor(rng() * ties.length) % ties.length;
  return ties[idx]!.part;
}

type SoloCandidate = {
  players: BmPlayer[];
  part: Partition;
  gameType: BmGameType;
  entryIds: string[];
  /** 게임 수 합(작을수록 우선) · 대기 합 */
  priorityGames: number;
  priorityWait: number;
  cost: number;
};

/**
 * 큐에서 게임을 만든다(FR-I06).
 * four → 그대로, pair → 상대 짝/솔로 2, solo → 4명 자동 2:2.
 */
export function matchBadmintonGames(input: BmMatchInput): BmMatchResult {
  const byId = new Map(input.players.map((p) => [p.id, p]));
  const constraints = input.constraints ?? [];
  const allowDiff = input.rules.allowDiffAsOpponents === true;
  const partners = countMap(input.history?.partnerCounts);
  const opponents = countMap(input.history?.opponentCounts);
  const rng = createRng(input.seed);
  const maxGames = input.maxGames ?? Number.POSITIVE_INFINITY;

  const remaining = new Set(input.queue.map((q) => q.id));
  const entryById = new Map(input.queue.map((q) => [q.id, q]));
  const usedPlayers = new Set<string>();
  const games: BmMatchedGame[] = [];
  const deferred: BmDeferReason[] = [];
  const deferredKeys = new Set<string>();

  const pushDefer = (code: BmDeferReasonCode, playerIds: string[]) => {
    const key = `${code}:${[...playerIds].sort().join(',')}`;
    if (deferredKeys.has(key)) return;
    deferredKeys.add(key);
    deferred.push({ code, playerIds: [...playerIds].sort() });
  };

  const overConsecutive = (id: string): boolean => {
    const p = byId.get(id);
    if (!p) return true;
    return p.consecutiveGames >= input.rules.maxConsecutive;
  };

  const entryPlayers = (e: BmQueueEntry): BmPlayer[] | null => {
    const ps: BmPlayer[] = [];
    for (const id of e.userIds) {
      const p = byId.get(id);
      if (!p) return null;
      ps.push(p);
    }
    return ps;
  };

  const sortedQueue = [...input.queue].sort((a, b) => {
    if (a.createdAtMs !== b.createdAtMs) return a.createdAtMs - b.createdAtMs;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });

  // ── 1) four: 매칭 없이 순서 진입 ──
  for (const e of sortedQueue) {
    if (games.length >= maxGames) break;
    if (e.mode !== 'four' || !remaining.has(e.id)) continue;
    if (e.userIds.length !== 4) continue;
    if (e.userIds.some((id) => usedPlayers.has(id))) continue;

    const blocked = e.userIds.filter(overConsecutive);
    if (blocked.length > 0) {
      pushDefer('consecutive', blocked);
      continue;
    }
    const ps = entryPlayers(e);
    if (!ps) continue;
    const gt = e.gameType;
    if (!gradeGapOk(ps, input.rules.maxGradeGap)) {
      pushDefer('grade_gap', e.userIds);
      continue;
    }
    if (!genderOk(ps, gt)) {
      pushDefer('game_type', e.userIds);
      continue;
    }

    // four는 줄 선 순서 그대로(매칭 재배치 없음)
    const part: Partition = {
      team1: [e.userIds[0]!, e.userIds[1]!],
      team2: [e.userIds[2]!, e.userIds[3]!],
    };
    if (!constraintOk(part, e.userIds, constraints, allowDiff)) {
      pushDefer('constraint', e.userIds);
      continue;
    }
    if (gt === 'xd' && !xdTeamsOk(part.team1, part.team2, byId)) {
      pushDefer('game_type', e.userIds);
      continue;
    }

    games.push({
      team1: part.team1,
      team2: part.team2,
      source: 'four',
      gameType: gt,
      queueEntryIds: [e.id],
    });
    remaining.delete(e.id);
    for (const id of e.userIds) usedPlayers.add(id);
  }

  // ── 2) pair: 다른 pair 또는 solo 2 ──
  const tryConsume = (ids: string[], entryIds: string[]) => {
    for (const id of ids) usedPlayers.add(id);
    for (const eid of entryIds) remaining.delete(eid);
  };

  let pairProgress = true;
  while (pairProgress && games.length < maxGames) {
    pairProgress = false;
    const pairs = sortedQueue.filter(
      (e) => e.mode === 'pair' && remaining.has(e.id) && e.userIds.length === 2,
    );

    for (const e of pairs) {
      if (games.length >= maxGames) break;
      if (!remaining.has(e.id)) continue;
      if (e.userIds.some((id) => usedPlayers.has(id))) continue;

      const blocked = e.userIds.filter(overConsecutive);
      if (blocked.length > 0) {
        pushDefer('consecutive', blocked);
        continue;
      }

      // 다른 pair
      let matched = false;
      for (const other of pairs) {
        if (other.id === e.id || !remaining.has(other.id)) continue;
        if (other.userIds.some((id) => usedPlayers.has(id))) continue;
        const blockedO = other.userIds.filter(overConsecutive);
        if (blockedO.length > 0) continue;

        const gt = resolveGameType([e.gameType, other.gameType]);
        if (gt == null) continue;
        const fourIds = [...e.userIds, ...other.userIds];
        const four = fourIds.map((id) => byId.get(id)!).filter(Boolean);
        if (four.length !== 4) continue;

        const fixed: Partition = {
          team1: [e.userIds[0]!, e.userIds[1]!],
          team2: [other.userIds[0]!, other.userIds[1]!],
        };
        if (!gradeGapOk(four, input.rules.maxGradeGap)) continue;
        if (!genderOk(four, gt)) continue;
        if (!constraintOk(fixed, fourIds, constraints, allowDiff)) continue;
        if (gt === 'xd' && !xdTeamsOk(fixed.team1, fixed.team2, byId)) continue;

        games.push({
          team1: fixed.team1,
          team2: fixed.team2,
          source: 'pair',
          gameType: gt,
          queueEntryIds: [e.id, other.id],
        });
        tryConsume(fourIds, [e.id, other.id]);
        matched = true;
        pairProgress = true;
        break;
      }
      if (matched) continue;

      // solo 2
      const solos = sortedQueue.filter(
        (s) =>
          s.mode === 'solo' &&
          remaining.has(s.id) &&
          s.userIds.length === 1 &&
          !usedPlayers.has(s.userIds[0]!) &&
          !overConsecutive(s.userIds[0]!),
      );
      const soloPlayers = sortPlayers(
        solos
          .map((s) => byId.get(s.userIds[0]!))
          .filter((p): p is BmPlayer => p != null),
      );

      type SoloPairOpt = {
        a: BmPlayer;
        b: BmPlayer;
        ea: BmQueueEntry;
        eb: BmQueueEntry;
        gt: BmGameType;
        part: Partition;
        cost: number;
      };
      const opts: SoloPairOpt[] = [];

      for (let i = 0; i < soloPlayers.length; i++) {
        for (let j = i + 1; j < soloPlayers.length; j++) {
          const a = soloPlayers[i]!;
          const b = soloPlayers[j]!;
          const ea = solos.find((s) => s.userIds[0] === a.id)!;
          const eb = solos.find((s) => s.userIds[0] === b.id)!;
          const gt = resolveGameType([e.gameType, ea.gameType, eb.gameType]);
          if (gt == null) continue;
          const four = [byId.get(e.userIds[0]!)!, byId.get(e.userIds[1]!)!, a, b];
          if (four.some((p) => p == null)) continue;
          if (!gradeGapOk(four, input.rules.maxGradeGap)) continue;
          if (!genderOk(four, gt)) continue;
          const part: Partition = {
            team1: [e.userIds[0]!, e.userIds[1]!],
            team2: [a.id, b.id],
          };
          const fourIds = [...e.userIds, a.id, b.id];
          if (!constraintOk(part, fourIds, constraints, allowDiff)) continue;
          if (gt === 'xd' && !xdTeamsOk(part.team1, part.team2, byId)) continue;
          const scored = scorePartition(part, byId, partners, opponents);
          opts.push({ a, b, ea, eb, gt, part, cost: scored.cost });
        }
      }

      if (opts.length === 0) continue;
      opts.sort((x, y) => {
        const g = x.a.gamesPlayed + x.b.gamesPlayed - (y.a.gamesPlayed + y.b.gamesPlayed);
        if (g !== 0) return g;
        const w = x.a.queuedAtMs + x.b.queuedAtMs - (y.a.queuedAtMs + y.b.queuedAtMs);
        if (w !== 0) return w;
        if (x.cost !== y.cost) return x.cost - y.cost;
        return x.a.id < y.a.id ? -1 : 1;
      });
      const bestCost = opts[0]!.cost;
      const bestGames = opts[0]!.a.gamesPlayed + opts[0]!.b.gamesPlayed;
      const ties = opts.filter(
        (o) =>
          o.a.gamesPlayed + o.b.gamesPlayed === bestGames && o.cost === bestCost,
      );
      const pick = ties[Math.floor(rng() * ties.length) % ties.length]!;
      games.push({
        team1: pick.part.team1,
        team2: pick.part.team2,
        source: 'pair',
        gameType: pick.gt,
        queueEntryIds: [e.id, pick.ea.id, pick.eb.id],
      });
      tryConsume([...e.userIds, pick.a.id, pick.b.id], [e.id, pick.ea.id, pick.eb.id]);
      pairProgress = true;
    }
  }

  // ── 3) solo 자동 매칭 ──
  let soloProgress = true;
  while (soloProgress && games.length < maxGames) {
    soloProgress = false;
    const soloEntries = sortedQueue.filter(
      (s) =>
        s.mode === 'solo' &&
        remaining.has(s.id) &&
        s.userIds.length === 1 &&
        !usedPlayers.has(s.userIds[0]!),
    );

    const available: { entry: BmQueueEntry; player: BmPlayer }[] = [];
    const consecutiveBlocked: string[] = [];
    for (const s of soloEntries) {
      const id = s.userIds[0]!;
      if (overConsecutive(id)) {
        consecutiveBlocked.push(id);
        continue;
      }
      const p = byId.get(id);
      if (p) available.push({ entry: s, player: p });
    }
    if (consecutiveBlocked.length > 0) {
      pushDefer('consecutive', consecutiveBlocked);
    }

    if (available.length < 4) {
      if (available.length > 0) {
        pushDefer(
          'insufficient',
          available.map((a) => a.player.id),
        );
      }
      break;
    }

    const sorted = sortPlayers(available.map((a) => a.player));
    const candidates: SoloCandidate[] = [];

    // 게임 수 적은 쪽부터 풀을 키우며 유효 조합 탐색
    for (let poolSize = 4; poolSize <= sorted.length; poolSize++) {
      const pool = sorted.slice(0, poolSize);
      for (const combo of combinations(pool, 4)) {
        const entryIds: string[] = [];
        const types: BmGameType[] = [];
        for (const p of combo) {
          const row = available.find((a) => a.player.id === p.id)!;
          entryIds.push(row.entry.id);
          types.push(row.entry.gameType);
        }
        const gt = resolveGameType(types);
        if (gt == null) continue;
        if (!gradeGapOk(combo, input.rules.maxGradeGap)) continue;
        if (!genderOk(combo, gt)) continue;
        const part = bestPartition(
          combo,
          gt,
          input.rules.maxGradeGap,
          byId,
          constraints,
          allowDiff,
          partners,
          opponents,
          rng,
        );
        if (!part) continue;
        const scored = scorePartition(part, byId, partners, opponents);
        candidates.push({
          players: combo,
          part,
          gameType: gt,
          entryIds,
          priorityGames: combo.reduce((s, p) => s + p.gamesPlayed, 0),
          priorityWait: combo.reduce((s, p) => s + p.queuedAtMs, 0),
          cost: scored.cost,
        });
      }
      if (candidates.length > 0) break; // 가장 작은(우선) 풀에서 찾으면 중단
    }

    if (candidates.length === 0) {
      // 급수 차로만 막혔는지 판별
      const top4 = sorted.slice(0, 4);
      const types = top4.map((p) => {
        const row = available.find((a) => a.player.id === p.id)!;
        return row.entry.gameType;
      });
      const gt = resolveGameType(types);
      if (gt != null && !gradeGapOk(top4, input.rules.maxGradeGap)) {
        pushDefer(
          'grade_gap',
          top4.map((p) => p.id),
        );
      } else if (gt == null || (gt != null && !genderOk(top4, gt))) {
        pushDefer(
          'game_type',
          top4.map((p) => p.id),
        );
      } else {
        pushDefer(
          'constraint',
          top4.map((p) => p.id),
        );
      }
      break;
    }

    const candKey = (c: SoloCandidate) => {
      const ids = c.players
        .map((p) => p.id)
        .sort()
        .join(',');
      return `${c.priorityGames.toString().padStart(6, '0')}|${c.priorityWait
        .toString()
        .padStart(12, '0')}|${c.cost.toString().padStart(8, '0')}|${ids}`;
    };
    candidates.sort((a, b) => {
      const ka = candKey(a);
      const kb = candKey(b);
      return ka < kb ? -1 : ka > kb ? 1 : 0;
    });

    const best = candidates[0]!;
    const bestPrefix = candKey(best).split('|').slice(0, 3).join('|');
    const ties = candidates.filter(
      (c) => candKey(c).split('|').slice(0, 3).join('|') === bestPrefix,
    );
    const pick = ties[Math.floor(rng() * ties.length) % ties.length]!;

    games.push({
      team1: pick.part.team1,
      team2: pick.part.team2,
      source: 'auto',
      gameType: pick.gameType,
      queueEntryIds: pick.entryIds,
    });
    tryConsume(
      pick.players.map((p) => p.id),
      pick.entryIds,
    );
    soloProgress = true;
  }

  return {
    games,
    remainingQueueIds: [...remaining].sort(),
    deferred,
  };
}

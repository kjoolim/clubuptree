import type { BoardSnapshot, SessionGame, SessionPlayer, SessionQueueEntry } from './api';

export type CourtTile = {
  no: number;
  label: string;
  blocked: boolean;
  game: SessionGame | null;
  /** playing 경과 분, called면 null */
  elapsedMin: number | null;
  calledAgoMin: number | null;
  scoreLabel: string | null;
};

export type WaitingRow = {
  key: string;
  kind: 'game' | 'queue';
  rank: number;
  game?: SessionGame;
  queue?: SessionQueueEntry;
  mine: boolean;
};

export type MyStatus = {
  state: SessionPlayer['state'] | 'absent';
  gamesPlayed: number;
  /** 내 다음 대기 순위 (1부터), 없으면 null */
  waitRank: number | null;
};

export function shortName(full: string, meId: string, userId: string, meLabel: string): string {
  if (userId === meId) return meLabel;
  const t = full.trim();
  if (!t) return '·';
  return t.length <= 2 ? t : t.slice(0, 1);
}

export function playerLabel(
  userId: string,
  names: Record<string, string>,
  grades: Record<string, string>,
  meId: string,
  meLabel: string,
): string {
  const name = shortName(names[userId] ?? '', meId, userId, meLabel);
  const g = grades[userId];
  return g ? `${name}${g}` : name;
}

export function teamPairLabel(
  ids: string[],
  names: Record<string, string>,
  grades: Record<string, string>,
  meId: string,
  meLabel: string,
  nameSep = '·',
): string {
  return ids.map((id) => playerLabel(id, names, grades, meId, meLabel)).join(nameSep);
}

export function sourceLabelKey(source: SessionGame['source'] | SessionQueueEntry['mode']): string {
  if (source === 'auto' || source === 'solo') return 'session.board.sourceAuto';
  if (source === 'pair') return 'session.board.sourcePair';
  if (source === 'four') return 'session.board.sourceFour';
  return 'session.board.sourceManual';
}

export function scoreLine(game: SessionGame): string | null {
  if (game.status !== 'playing' || game.scores.length === 0) return null;
  const last = game.scores[game.scores.length - 1]!;
  return `${last.t1} : ${last.t2}`;
}

export function minutesSince(iso: string | null, nowMs: number): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  return Math.max(0, Math.floor((nowMs - t) / 60000));
}

export function buildCourtTiles(board: BoardSnapshot, nowMs: number): CourtTile[] {
  return board.session.courts.map((c) => {
    const game =
      board.games.find(
        (g) => g.court_no === c.no && (g.status === 'playing' || g.status === 'called'),
      ) ?? null;
    return {
      no: c.no,
      label: c.label,
      blocked: Boolean(c.blocked),
      game,
      elapsedMin: game?.status === 'playing' ? minutesSince(game.started_at, nowMs) : null,
      calledAgoMin: game?.status === 'called' ? minutesSince(game.called_at, nowMs) : null,
      scoreLabel: game ? scoreLine(game) : null,
    };
  });
}

/** 대기 목록: queued 게임 + 미매칭 큐 (코트 대기 순서) */
export function buildWaitingRows(board: BoardSnapshot, meId: string): WaitingRow[] {
  const queuedGames = board.games
    .filter((g) => g.status === 'queued')
    .sort((a, b) => a.seq - b.seq);
  const rows: WaitingRow[] = [];
  let rank = 1;
  for (const g of queuedGames) {
    const mine = [...g.team1, ...g.team2].includes(meId);
    rows.push({ key: `g-${g.id}`, kind: 'game', rank, game: g, mine });
    rank += 1;
  }
  for (const q of board.queue) {
    rows.push({
      key: `q-${q.id}`,
      kind: 'queue',
      rank,
      queue: q,
      mine: q.user_ids.includes(meId),
    });
    rank += 1;
  }
  return rows;
}

export function findMyNextGame(
  board: BoardSnapshot,
  meId: string,
): { game: SessionGame; waitRank: number } | null {
  const rows = buildWaitingRows(board, meId);
  const hit = rows.find((r) => r.mine && r.kind === 'game' && r.game);
  if (hit?.game) return { game: hit.game, waitRank: hit.rank };
  const called = board.games.find(
    (g) =>
      (g.status === 'called' || g.status === 'playing') &&
      [...g.team1, ...g.team2].includes(meId),
  );
  if (called) return { game: called, waitRank: 0 };
  return null;
}

export function myStatus(board: BoardSnapshot, meId: string): MyStatus {
  const p = board.players.find((x) => x.user_id === meId);
  if (!p || p.state === 'out') {
    return { state: p?.state === 'out' ? 'out' : 'absent', gamesPlayed: p?.games_played ?? 0, waitRank: null };
  }
  const next = findMyNextGame(board, meId);
  return {
    state: p.state,
    gamesPlayed: p.games_played,
    waitRank: next && next.waitRank > 0 ? next.waitRank : null,
  };
}

export function waitingSummary(board: BoardSnapshot): { games: number; solo: number } {
  const games = board.games.filter((g) => g.status === 'queued').length;
  const solo = board.queue.filter((q) => q.mode === 'solo').length;
  return { games: games + board.queue.filter((q) => q.mode !== 'solo').length, solo };
}

/** 코트 라벨은 호출측 i18n으로 만든다(하드코딩 금지). */
export function defaultCourts(
  count: number,
  labelFor: (no: number) => string,
): { no: number; label: string; blocked: boolean }[] {
  const n = Math.min(20, Math.max(1, count));
  return Array.from({ length: n }, (_, i) => ({
    no: i + 1,
    label: labelFor(i + 1),
    blocked: false,
  }));
}
